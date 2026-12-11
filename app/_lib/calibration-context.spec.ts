import CalibrationContext, {
  ContextIssueCode,
  ContextIssueSeverity,
  diagnoseCalibrationContext,
  estimateBrowserZoom,
  getContextSignature,
  getHasClientScreenMoved,
  getInvalidatingIssues,
} from "@/_lib/calibration-context";

const base: CalibrationContext = {
  windowInnerWidth: 1920,
  windowInnerHeight: 1080,
  windowScreenTop: 0,
  windowScreenLeft: 1920,
  devicePixelRatio: 1,
  clientScreenTop: 0,
  clientScreenLeft: 1920,
  fullScreen: true,
  screenWidth: 1920,
  screenHeight: 1080,
  screenOriginLeft: 1920,
  screenOriginTop: 0,
  screenLabel: null,
  screenCount: null,
  isExtended: true,
  windowOuterWidth: 1920,
  windowOuterHeight: 1080,
  visualViewportScale: 1,
};

function codes(e: CalibrationContext | null, c: CalibrationContext) {
  return diagnoseCalibrationContext(e, c).map((i) => i.code);
}

describe("diagnoseCalibrationContext", () => {
  it("reports nothing when nothing changed", () => {
    expect(codes(base, base)).toEqual([]);
  });

  it("detects browser zoom (screen size unchanged)", () => {
    const issues = diagnoseCalibrationContext(base, {
      ...base,
      devicePixelRatio: 1.1,
      windowInnerWidth: 1745,
      windowInnerHeight: 982,
    });
    expect(issues.map((i) => i.code)).toEqual([
      ContextIssueCode.BrowserZoom,
      ContextIssueCode.BrowserZoomActive,
    ]);
    expect(issues[0].severity).toBe(ContextIssueSeverity.Invalid);
    expect(issues[0].values?.change).toBe(110);
  });

  it("detects OS display scaling (screen CSS size changes)", () => {
    expect(
      codes(base, {
        ...base,
        devicePixelRatio: 1.25,
        screenWidth: 1536,
        screenHeight: 864,
        windowInnerWidth: 1536,
        windowInnerHeight: 864,
        windowOuterWidth: 1536,
        windowOuterHeight: 864,
      }),
    ).toEqual([ContextIssueCode.OsScaling]);
  });

  it("falls back to a pixel ratio change for old saved contexts", () => {
    const old: CalibrationContext = {
      windowInnerWidth: 1920,
      windowInnerHeight: 1080,
      windowScreenTop: 0,
      windowScreenLeft: 0,
      devicePixelRatio: 1,
      clientScreenTop: null,
      clientScreenLeft: null,
      fullScreen: true,
    };
    expect(
      codes(old, { ...base, windowScreenLeft: 0, devicePixelRatio: 2 }),
    ).toContain(ContextIssueCode.DevicePixelRatio);
  });

  it("detects a move to another screen", () => {
    expect(
      codes(base, {
        ...base,
        screenOriginLeft: 0,
        windowScreenLeft: 0,
        devicePixelRatio: 2,
      }),
    ).toEqual([ContextIssueCode.ScreenChanged]);
    expect(
      codes(
        { ...base, screenLabel: "Projector" },
        { ...base, screenLabel: "Built-in Retina Display" },
      ),
    ).toEqual([ContextIssueCode.ScreenChanged]);
  });

  it("detects resolution changes", () => {
    expect(
      codes(base, {
        ...base,
        screenWidth: 1280,
        screenHeight: 720,
        windowInnerWidth: 1280,
        windowInnerHeight: 720,
        windowOuterWidth: 1280,
        windowOuterHeight: 720,
      }),
    ).toEqual([ContextIssueCode.Resolution]);
  });

  it("detects leaving full screen and warns about not being full screen", () => {
    const issues = diagnoseCalibrationContext(base, {
      ...base,
      fullScreen: false,
      windowInnerHeight: 950,
    });
    expect(issues.map((i) => i.code)).toEqual([
      ContextIssueCode.ExitedFullScreen,
      ContextIssueCode.NotFullScreen,
    ]);
    expect(issues[1].severity).toBe(ContextIssueSeverity.Warning);
  });

  it("detects window resizes and moves", () => {
    const e = { ...base, fullScreen: false };
    expect(codes(e, { ...e, windowInnerWidth: 1000 })).toEqual([
      ContextIssueCode.WindowSize,
      ContextIssueCode.NotFullScreen,
    ]);
    expect(codes(e, { ...e, windowScreenTop: 40 })).toEqual([
      ContextIssueCode.WindowMoved,
      ContextIssueCode.NotFullScreen,
    ]);
  });

  it("detects displays being connected or disconnected", () => {
    const issues = diagnoseCalibrationContext(base, {
      ...base,
      isExtended: false,
    });
    expect(issues.map((i) => i.code)).toEqual([
      ContextIssueCode.DisplaysChanged,
      ContextIssueCode.SingleOrMirrored,
    ]);
    expect(
      codes({ ...base, screenCount: 2 }, { ...base, screenCount: 3 }),
    ).toEqual([ContextIssueCode.DisplaysChanged]);
  });

  it("explains a single (or mirrored) display without a saved context", () => {
    const issues = diagnoseCalibrationContext(null, {
      ...base,
      isExtended: false,
    });
    expect(issues).toEqual([
      {
        code: ContextIssueCode.SingleOrMirrored,
        severity: ContextIssueSeverity.Info,
      },
    ]);
    expect(getInvalidatingIssues(issues)).toEqual([]);
  });

  it("detects pinch zoom", () => {
    expect(codes(base, { ...base, visualViewportScale: 1.5 })).toEqual([
      ContextIssueCode.PinchZoom,
    ]);
  });

  it("ignores unknown values", () => {
    expect(
      codes(
        { ...base, isExtended: null, screenOriginLeft: null },
        { ...base, isExtended: false, screenOriginLeft: 0 },
      ),
    ).toEqual([ContextIssueCode.SingleOrMirrored]);
  });
});

describe("estimateBrowserZoom", () => {
  it("estimates zoom in full screen only", () => {
    expect(
      estimateBrowserZoom({
        ...base,
        windowInnerWidth: 1536,
        windowInnerHeight: 864,
      }),
    ).toBeCloseTo(1.25);
    expect(
      estimateBrowserZoom({
        ...base,
        fullScreen: false,
        windowInnerWidth: 1536,
      }),
    ).toBeNull();
    // Axes disagree: e.g. a docked panel.
    expect(estimateBrowserZoom({ ...base, windowInnerWidth: 1500 })).toBeNull();
  });
});

describe("signatures", () => {
  it("ignores fluctuating client screen offsets", () => {
    expect(getContextSignature(base)).toBe(
      getContextSignature({ ...base, clientScreenTop: 2, windowOuterWidth: 5 }),
    );
    expect(getContextSignature(base)).not.toBe(
      getContextSignature({ ...base, devicePixelRatio: 2 }),
    );
    expect(getContextSignature(null)).toBe("none");
  });
});

describe("getHasClientScreenMoved", () => {
  it("tolerates small fluctuations", () => {
    const e = { ...base, fullScreen: false };
    expect(getHasClientScreenMoved(e, { ...e, clientScreenTop: 2 })).toBe(
      false,
    );
    expect(getHasClientScreenMoved(e, { ...e, clientScreenTop: 20 })).toBe(
      true,
    );
    expect(
      getHasClientScreenMoved(base, { ...base, clientScreenTop: 20 }),
    ).toBe(false);
  });
});
