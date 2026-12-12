import { useEffect, useRef, RefObject } from "react";
import Matrix, { inverse } from "ml-matrix";
import { Projection, buildWarpMesh, meshIndices, WarpMesh } from "@/_lib/warp";

/**
 * Draws the pattern through the refined (multi-point) warp.
 *
 * CSS matrix3d can only express a homography, so when the refined calibration
 * is on, the pattern's DOM (PDF page canvases or the SVG) is kept for layout
 * but made invisible. Its pixels are uploaded as WebGL textures and drawn over
 * a mesh whose vertices are mapped through the warp. The mesh is rebuilt on
 * the CPU when the transform changes (a few thousand vertices, well under a
 * millisecond), and textures are only re-uploaded when the content changes,
 * so dragging stays smooth.
 *
 * Overlapping pages (stitching with edge insets) are combined with a "darken"
 * (MIN) blend, the same as the DOM's mix-blend-mode.
 */

interface Source {
  element: Element;
  /** Pattern-space rectangle (CSS px) covered by the source. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** What to upload. */
  image: TexImageSource;
}

interface TextureEntry {
  texture: WebGLTexture;
  image: TexImageSource;
  version: number;
}

const VERTEX_SHADER = `
attribute vec2 a_screen;
attribute vec2 a_pattern;
uniform vec2 u_viewport;
varying vec2 v_pattern;
void main() {
  v_pattern = a_pattern;
  vec2 clip = a_screen / u_viewport * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `
precision highp float;
uniform sampler2D u_texture;
uniform vec4 u_rect;
varying vec2 v_pattern;
void main() {
  vec2 uv = (v_pattern - u_rect.xy) / u_rect.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) {
    discard;
  }
  gl_FragColor = vec4(texture2D(u_texture, uv).rgb, 1.0);
}`;

const MIN_EXT = 0x8007;
const MAX_EXT = 0x8008;

/** Offset of `el` relative to `ancestor` in layout (untransformed) CSS px. */
function layoutOffset(el: HTMLElement, ancestor: HTMLElement) {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== ancestor) {
    x += node.offsetLeft;
    y += node.offsetTop;
    const parent = node.offsetParent as HTMLElement | null;
    if (parent && parent !== ancestor && !ancestor.contains(parent)) {
      // The ancestor isn't positioned; subtract its own offset.
      x -= ancestor.offsetLeft;
      y -= ancestor.offsetTop;
      break;
    }
    node = parent;
  }
  return { x, y };
}

/** Rasterizes an SVG document to a canvas at the given scale. */
async function rasterizeSvg(
  svg: SVGSVGElement,
  patternScale: number,
  pixelScale: number,
  maxSize: number,
): Promise<HTMLCanvasElement | null> {
  const width = svg.width.baseVal.value;
  const height = svg.height.baseVal.value;
  if (!(width > 0) || !(height > 0)) return null;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("style", "background-color: white;");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  const text = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(
    new Blob([text], { type: "image/svg+xml;charset=utf-8" }),
  );
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const cssW = width * patternScale;
    const cssH = height * patternScale;
    let scale = pixelScale;
    const maxArea = 16_777_216 / 2;
    if (cssW * cssH * scale * scale > maxArea) {
      scale = Math.sqrt(maxArea / (cssW * cssH));
    }
    scale = Math.min(scale, maxSize / cssW, maxSize / cssH);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(cssW * scale));
    canvas.height = Math.max(1, Math.floor(cssH * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch (e) {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

class WarpRenderer {
  gl: WebGLRenderingContext;
  isWebGL2: boolean;
  program: WebGLProgram;
  screenBuffer: WebGLBuffer;
  patternBuffer: WebGLBuffer;
  indexBuffer: WebGLBuffer;
  indexCount = 0;
  indexKey = "";
  maxTextureSize: number;
  minMax: { min: number; max: number } | null;
  anisotropy: { ext: any; max: number } | null;
  textures = new Map<Element, TextureEntry>();
  loc: {
    screen: number;
    pattern: number;
    viewport: WebGLUniformLocation | null;
    rect: WebGLUniformLocation | null;
    texture: WebGLUniformLocation | null;
  };

  constructor(gl: WebGLRenderingContext, isWebGL2: boolean) {
    this.gl = gl;
    this.isWebGL2 = isWebGL2;
    const vs = this.compile(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = this.compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const program = gl.createProgram();
    if (!program) throw new Error("createProgram failed");
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "link failed");
    }
    this.program = program;
    this.screenBuffer = gl.createBuffer()!;
    this.patternBuffer = gl.createBuffer()!;
    this.indexBuffer = gl.createBuffer()!;
    this.loc = {
      screen: gl.getAttribLocation(program, "a_screen"),
      pattern: gl.getAttribLocation(program, "a_pattern"),
      viewport: gl.getUniformLocation(program, "u_viewport"),
      rect: gl.getUniformLocation(program, "u_rect"),
      texture: gl.getUniformLocation(program, "u_texture"),
    };
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.minMax =
      isWebGL2 || gl.getExtension("EXT_blend_minmax")
        ? { min: MIN_EXT, max: MAX_EXT }
        : null;
    const aniso =
      gl.getExtension("EXT_texture_filter_anisotropic") ??
      gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");
    this.anisotropy = aniso
      ? {
          ext: aniso,
          max: Math.min(
            8,
            gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT),
          ),
        }
      : null;
  }

  compile(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) throw new Error("createShader failed");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) ?? "compile failed");
    }
    return shader;
  }

  /** Fits an image into the maximum texture size, if needed. */
  fit(image: TexImageSource): TexImageSource {
    const w = (image as HTMLCanvasElement).width;
    const h = (image as HTMLCanvasElement).height;
    const max = this.maxTextureSize;
    if (w <= max && h <= max) return image;
    const s = Math.min(max / w, max / h);
    const c = document.createElement("canvas");
    c.width = Math.floor(w * s);
    c.height = Math.floor(h * s);
    c
      .getContext("2d")
      ?.drawImage(image as CanvasImageSource, 0, 0, c.width, c.height);
    return c;
  }

  updateTextures(sources: Source[], version: number) {
    const gl = this.gl;
    const live = new Set(sources.map((s) => s.element));
    for (const [el, entry] of Array.from(this.textures.entries())) {
      if (!live.has(el)) {
        gl.deleteTexture(entry.texture);
        this.textures.delete(el);
      }
    }
    for (const source of sources) {
      const entry = this.textures.get(source.element);
      if (entry && entry.version === version && entry.image === source.image) {
        continue;
      }
      const texture = entry?.texture ?? gl.createTexture();
      if (!texture) continue;
      const image = this.fit(source.image);
      const w = (image as HTMLCanvasElement).width;
      const h = (image as HTMLCanvasElement).height;
      if (!(w > 0 && h > 0)) continue;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        image,
      );
      const pot = (n: number) => (n & (n - 1)) === 0;
      const mipmap = this.isWebGL2 || (pot(w) && pot(h));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (mipmap) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(
          gl.TEXTURE_2D,
          gl.TEXTURE_MIN_FILTER,
          gl.LINEAR_MIPMAP_LINEAR,
        );
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      }
      if (this.anisotropy) {
        gl.texParameterf(
          gl.TEXTURE_2D,
          this.anisotropy.ext.TEXTURE_MAX_ANISOTROPY_EXT,
          this.anisotropy.max,
        );
      }
      this.textures.set(source.element, {
        texture,
        image: source.image,
        version,
      });
    }
  }

  draw(mesh: WarpMesh, sources: Source[], cssWidth: number, cssHeight: number) {
    const gl = this.gl;
    const canvas = gl.canvas as HTMLCanvasElement;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(1, 1, 1, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.screenBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.screen, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.loc.screen);
    gl.vertexAttribPointer(this.loc.screen, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.patternBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.pattern, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.loc.pattern);
    gl.vertexAttribPointer(this.loc.pattern, 2, gl.FLOAT, false, 0, 0);

    const key = `${mesh.cols}x${mesh.rows}`;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
    if (key !== this.indexKey) {
      const indices = meshIndices(mesh.cols, mesh.rows);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      this.indexCount = indices.length;
      this.indexKey = key;
    }

    gl.uniform2f(this.loc.viewport, cssWidth, cssHeight);
    gl.uniform1i(this.loc.texture, 0);
    gl.activeTexture(gl.TEXTURE0);

    gl.enable(gl.BLEND);
    if (this.minMax) {
      // Darken: RGB = min(src, dst). Alpha = max so covered pixels are opaque.
      gl.blendEquationSeparate(this.minMax.min, this.minMax.max);
      gl.blendFunc(gl.ONE, gl.ONE);
    } else {
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ZERO);
    }

    for (const source of sources) {
      const entry = this.textures.get(source.element);
      if (!entry) continue;
      gl.bindTexture(gl.TEXTURE_2D, entry.texture);
      gl.uniform4f(
        this.loc.rect,
        source.x,
        source.y,
        source.width,
        source.height,
      );
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
    }
  }

  dispose() {
    const gl = this.gl;
    for (const entry of Array.from(this.textures.values())) {
      gl.deleteTexture(entry.texture);
    }
    this.textures.clear();
  }
}

export default function WarpedPatternCanvas({
  sourceRef,
  projection,
  localTransform,
  calibrationWidthPx,
  calibrationHeightPx,
  contentVersion,
  patternScale,
  filter,
  onStatus,
}: {
  /** The element that holds the (hidden) pattern DOM, in pattern space. */
  sourceRef: RefObject<HTMLElement>;
  projection: Projection;
  localTransform: Matrix;
  calibrationWidthPx: number;
  calibrationHeightPx: number;
  /** Changes whenever the pattern's pixels change (page rendered, layers…). */
  contentVersion: number;
  patternScale: number;
  /** CSS filter applied to the pattern DOM (theme, line thickness). */
  filter: string;
  /**
   * Reports whether this canvas is drawing the pattern ("drawing"), found
   * nothing to draw ("empty") or can't run here ("unsupported").
   */
  onStatus: (status: "drawing" | "empty" | "unsupported") => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<WarpRenderer | null>(null);
  const sourcesRef = useRef<Source[]>([]);
  const svgCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(
    null,
  );
  const frameRef = useRef<number | null>(null);
  const mutationVersionRef = useRef(0);
  const statusRef = useRef<string>("");
  const latest = useRef({
    projection,
    localTransform,
    calibrationWidthPx,
    calibrationHeightPx,
  });
  latest.current = {
    projection,
    localTransform,
    calibrationWidthPx,
    calibrationHeightPx,
  };

  function report(status: "drawing" | "empty" | "unsupported") {
    if (statusRef.current !== status) {
      statusRef.current = status;
      onStatus(status);
    }
  }

  function drawFrame() {
    frameRef.current = null;
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer) return;
    const dpr = window.devicePixelRatio || 1;
    const cssW = window.innerWidth;
    const cssH = window.innerHeight;
    const pxW = Math.round(cssW * dpr);
    const pxH = Math.round(cssH * dpr);
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
    const l = latest.current;
    const mesh = buildWarpMesh(
      l.projection,
      inverse(l.localTransform),
      cssW,
      cssH,
      l.calibrationWidthPx,
      l.calibrationHeightPx,
    );
    renderer.draw(mesh, sourcesRef.current, cssW, cssH);
  }

  function requestFrame() {
    if (frameRef.current === null) {
      frameRef.current = requestAnimationFrame(drawFrame);
    }
  }

  // Create the WebGL context once.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const attrs: WebGLContextAttributes = {
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
      preserveDrawingBuffer: false,
    };
    let gl: WebGLRenderingContext | null = canvas.getContext(
      "webgl2",
      attrs,
    ) as WebGLRenderingContext | null;
    const isWebGL2 = gl !== null;
    if (!gl) gl = canvas.getContext("webgl", attrs);
    if (!gl) {
      report("unsupported");
      return;
    }
    try {
      rendererRef.current = new WarpRenderer(gl, isWebGL2);
    } catch (e) {
      console.error("Warp renderer failed", e);
      report("unsupported");
      return;
    }
    const onLost = (e: Event) => {
      e.preventDefault();
      rendererRef.current = null;
      report("unsupported");
    };
    canvas.addEventListener("webglcontextlost", onLost);
    const onResize = () => requestFrame();
    window.addEventListener("resize", onResize);
    return () => {
      canvas.removeEventListener("webglcontextlost", onLost);
      window.removeEventListener("resize", onResize);
      rendererRef.current?.dispose();
      rendererRef.current = null;
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Collect the sources and upload textures when the content changes.
  useEffect(() => {
    let cancelled = false;
    const root = sourceRef.current;

    async function collect() {
      const renderer = rendererRef.current;
      if (!root || !renderer) return;
      const version = contentVersion * 1000 + mutationVersionRef.current;
      const sources: Source[] = [];
      root.querySelectorAll("canvas").forEach((c) => {
        const canvas = c as HTMLCanvasElement;
        if (!(canvas.width > 0 && canvas.height > 0)) return;
        if (!(canvas.clientWidth > 0 && canvas.clientHeight > 0)) return;
        const { x, y } = layoutOffset(canvas, root);
        sources.push({
          element: canvas,
          x,
          y,
          width: canvas.clientWidth,
          height: canvas.clientHeight,
          image: canvas,
        });
      });
      const object = root.querySelector("object");
      const svg = object?.contentDocument?.querySelector("svg");
      if (object && svg) {
        const width = svg.width.baseVal.value;
        const height = svg.height.baseVal.value;
        const pixelScale = Math.min(4, (window.devicePixelRatio || 1) * 2);
        const key = `${contentVersion}:${mutationVersionRef.current}:${width}x${height}:${patternScale}:${pixelScale}`;
        let raster =
          svgCacheRef.current?.key === key ? svgCacheRef.current.canvas : null;
        if (!raster) {
          raster = await rasterizeSvg(
            svg,
            patternScale,
            pixelScale,
            renderer.maxTextureSize,
          );
          if (cancelled) return;
          if (raster) svgCacheRef.current = { key, canvas: raster };
        }
        if (raster) {
          const { x, y } = layoutOffset(object as HTMLElement, root);
          sources.push({
            element: object,
            x,
            y,
            width: width * patternScale,
            height: height * patternScale,
            image: raster,
          });
        }
      }
      if (cancelled) return;
      sourcesRef.current = sources;
      renderer.updateTextures(sources, version);
      report(sources.length ? "drawing" : "empty");
      requestFrame();
    }

    collect();

    // Pages being added, removed or re-laid out.
    let pending: ReturnType<typeof setTimeout> | null = null;
    const observer = new MutationObserver((records) => {
      // The root's own style changes on every drag (its transform); ignore it.
      if (records.every((r) => r.target === root)) return;
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => {
        mutationVersionRef.current++;
        collect();
      }, 50);
    });
    // Layout appears when the pattern is shown (it is display: none while
    // calibrating), and changes when pages load.
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            if (pending) clearTimeout(pending);
            pending = setTimeout(() => {
              mutationVersionRef.current++;
              collect();
            }, 50);
          });
    if (root) {
      resizeObserver?.observe(root);
      observer.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["style", "width", "height", "data"],
      });
    }
    return () => {
      cancelled = true;
      observer.disconnect();
      resizeObserver?.disconnect();
      if (pending) clearTimeout(pending);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceRef, contentVersion, patternScale]);

  // Redraw whenever the geometry changes.
  useEffect(() => {
    requestFrame();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projection, localTransform, calibrationWidthPx, calibrationHeightPx]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute top-0 left-0 w-screen h-screen pointer-events-none"
      style={{ filter }}
    />
  );
}
