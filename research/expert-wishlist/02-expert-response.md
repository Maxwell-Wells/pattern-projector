# Pattern Projection: A Practitioner's Workflow Walkthrough and Feature Wish List

*Written from the cutting table: by a sewist, patternmaker, costume cutter, tailor and teacher who has cut with a projector since the days of tape on the floor and a borrowed office projector, and who has ruined enough fabric to have opinions.*

---

## How to read this document

- **Section A** walks through a real project from idea to bundled pieces. It notes where my body is (laptop, table, floor), whether my hands are free, and where things go wrong.
- **Section B** is the feature wish list, grouped by theme. Every feature has an ID (for example `CAL-03`) so the other sections can refer to it.
- **Section C** is my ranked Top 15.
- **Section D** lists anti-features: things that would make me stop trusting the software.
- **Section E** lists open questions where sewists honestly disagree.

One framing point first. A projector replaces two things: **paper** (printing, taping, tracing, storing) and **pattern weights plus tracing** (getting the outline onto the fabric). It does *not* replace my judgment about grain, nap, matching and fit. Software that tries to replace that judgment will be distrusted. Software that makes my judgment faster, more visible and more checkable will be loved.

The second framing point is **trust**. With paper I can lay a ruler on the piece and know it is right. With light I cannot touch it, and it moves if someone bumps the table. Every feature that lets me *verify* scale, square and position at a glance is worth more than any feature that adds capability.

---

# A. Workflow Narrative

## Stage 1: Choosing a project and pattern

**What's happening.** Someone sees a garment, a bag or a quilt and wants it. They browse indie pattern shops, the Big 4 catalogues, Instagram, costume references, vintage Etsy listings or their own drafting folder. They read the line drawing (not the styled photo), the fabric suggestions, the yardage chart, the notions list, and the finished garment measurements if the designer provides them.

**Where they are.** On the couch or at the computer, with no fabric involved yet. Often they go to the fabric store afterwards, or they are "shopping the stash" and standing in front of a shelf holding a folded 2.3 m piece and wondering whether it is enough.

**Beginner vs. advanced.**
- *Beginners* trust the yardage chart literally. They do not know that the chart assumes no nap and a specific width, or that "45 in. with nap" and "60 in. without nap" give wildly different numbers. They buy the wrong amount or the wrong fabric type (a woven for a knit pattern, a stiff denim for a drapey pattern).
- *Intermediates* know the yardage chart is generous and often want to know "can I squeeze this out of the 2 m I already have?"
- *Advanced and pro users* are thinking about the lay plan before they buy: plaid matching adds 10–25%, border prints change everything, and a production run needs a marker efficiency number, not a guess.
- *Costumers* often have a reference image and a budget, and they need to know whether the period-correct cut fits on 54 in. upholstery brocade with a 64 cm repeat.

**Pattern-source specifics.** Indie PDF patterns often include a "projector file" (a single page or layered file with no tiling). Many do not. Commercial tissue patterns are physical only. Vintage patterns may be unprinted (punched holes only) and single-size. Magazine patterns (Burda, Ottobre and similar) are traced from a nightmare sheet of overlapping lines in colours.

**Pain points and failure modes.**
- "I have 2.1 m of 140 cm linen. Does this pattern fit?" Today the answer is to print everything and lay it out on the floor, or to guess.
- The yardage chart does not cover my modified pattern (lengthened by 8 cm, sleeves widened).
- The chart does not cover my fabric width (a 112 cm vintage cotton, or a 150 cm wool coating).
- The projector file is missing or poorly made (no layers, or wrong page size).

**Where software helps.** Yardage estimation from *my actual pieces and my actual fabric width*, done before buying, would be transformational. So would a quick "does it fit in my stash piece?" check.

---

## Stage 2: Taking measurements and choosing a size

**What's happening.** Someone with a tape measure (and ideally a helper) takes bust/chest, high bust, waist, hip, back waist length, shoulder width, bicep and inseam. They compare these to the size chart, then (if they are smart) to the *finished garment measurements*, to understand ease. They pick a size, often a different one at bust, waist and hip, and plan to blend.

**Where they are.** Standing in front of a mirror, then at the computer or with the pattern envelope. Hands are busy holding the tape.

**Beginner vs. advanced.**
- *Beginners* pick their ready-to-wear size (wrong), or measure the full bust when they should use the high bust for a B-cup-drafted pattern. They do not know what ease is.
- *Intermediates* blend sizes between bust, waist and hip. They know their standard adjustments ("I always do a 1.5 cm swayback and lengthen the bodice 2 cm").
- *Advanced users* compare pattern measurements directly (they measure the flat pattern at the bust line, minus seam allowances and darts) and work from their own block.
- *Made-to-measure and production users* need a measurement profile per client or per size run.

**Pain points.**
- "I can't tell which size line I'm on when sizes nest closely." On a multi-size PDF the lines are 3–6 mm apart and differ only by dash pattern or colour. This is the single most common cutting error I see from students.
- Measuring the flat pattern on paper is tedious: you measure across, subtract seam allowances, subtract dart intakes, and double for the fold.
- Blending between sizes means drawing a smooth curve between nested lines by hand, which beginners do badly (a jagged step at the waist).

**Where software helps.** Highlight one size or a blend. Measure the pattern for me, net of allowances and darts. Show finished measurements against my body measurements, so ease is visible. Blend smoothly.

---

## Stage 3: Preparing the pattern file

This stage splits into several sub-stages, depending on the source.

### 3a. Importing a digital pattern

**What's happening.** At the laptop. Open the PDF. Decide which file to use: A0, copyshop, US letter/A4 tiled, or projector. Turn layers on and off to show only my size(s). Some patterns have a layer per size; some have one layer with everything; some have a layer for instructions and cutting layout that I must hide.

**Pain points.**
- PDFs that are not layered: all sizes are drawn in one layer.
- Layers named badly ("Layer 1", "Layer 2", …) or in a language I do not read.
- A0 files with multiple pieces per page and different page sizes inside one file.
- Only tiled US letter or A4 pages are available, so I need to "assemble" the tiles digitally. That means trimming margins, aligning the registration marks and dealing with overlap.
- Some patterns include a 1 in. or 5 cm test square; some do not. Some test squares are mislabeled, and some are drawn at the wrong size (it happens!).
- A scale problem from the start: a PDF exported "fit to page" by a careless designer, or a file previously printed and re-scanned.
- DXF/AAMA files from CAD (Gerber, Optitex, Lectra, Valentina/Seamly, CLO export) carry piece names, grainlines, notches, internal points and grade rules, but every exporter interprets the standard a bit differently.
- SVG from Inkscape or Illustrator: is it in mm, in px at 96 dpi, or px at 72 dpi? The scale is ambiguous.

### 3b. Digitizing a physical pattern (tissue, vintage, rub-off, magazine trace)

**What's happening.** Spread the tissue on the floor or table. Flatten it (warm, dry iron, low setting). Photograph it, or scan it in pieces on a flatbed scanner. Or (old-school) trace it onto paper, then photograph that.

**Pain points.**
- Lens distortion and perspective in phone photos: the photo of a 70 cm bodice is never truly square.
- Tissue wrinkles. Stretched tissue (it has been pinned 20 times) is no longer to scale.
- Unprinted vintage patterns: the information is in *punched holes and notches*, not lines.
- Magazine sheets: 40 overlapping pieces in 4 colours. I need to pick one outline out of spaghetti.
- Rub-offs of a ready-made garment: you pin-trace onto paper, then you need to "true" the lines (smooth curves, match seam lengths).
- Scale verification: I need a known reference in the photo (a cutting mat grid or a ruler).

### 3c. Cleaning up and organizing

**What's happening.** Naming pieces, confirming the grainline on each, confirming the "cut 2" or "cut 1 on fold" info, finding pieces that are on the instruction sheet but not drawn (rectangles such as ties, waistbands and bias strips given only as dimensions).

**Pain points.**
- "Cut 2 rectangles 6 × 45 cm" pieces are not drawn, so they get forgotten at cutting time. This is a constant failure.
- The cutting info sits on the pattern piece in small text that is unreadable when projected on fabric.

### 3d. Verifying scale

**What's happening.** Before I trust *anything*, I want the test square measured. On paper I would measure the printed square. In software I want to know the file is at 100% *before* I calibrate the projector, so that I know where the error comes from if something is off.

**Failure modes.** Scale errors stack: file scale × import scale × projector calibration. A 2% file error plus a 1% calibration error is a 6 cm error on a 2 m skirt panel.

---

## Stage 4: Fit adjustments and alterations

**What's happening.** Before cutting, apply standard alterations: FBA/SBA, lengthen or shorten at the lengthen/shorten lines, swayback wedge, broad or narrow back, forward shoulder, sloped shoulder, full bicep, full seat, flat seat, rounded back, high round hip. After a muslin (toile), make more targeted changes from the pinned-out wrinkles.

**Where they are.** At the table with paper, ruler, French curve, tape and scissors. Or now at the laptop. After a muslin: in front of a mirror with pins in the toile, then back to the pattern.

**Beginner vs. advanced.**
- *Beginners* are terrified of alterations, or do them incorrectly (an FBA without rotating the dart; lengthening the bodice but forgetting the facing).
- *Intermediates* do 2–4 standard adjustments every time and are bored of doing them again on every pattern.
- *Advanced users* "slash and spread" freely, rotate darts, convert darts to princess seams, and true seams afterwards.
- *Pros* grade and keep a block library.

**Pain points.**
- An adjustment to one piece must ripple to related pieces: lengthening the bodice means lengthening the facing and lining; changing the armhole means checking the sleeve cap; an FBA changes the side seam length, so the back must match or the dart must take up the difference.
- After alterations, seams must be *walked* (checked for matching length) and notches re-placed. Software that alters lines but not notches produces garments that do not go together.
- Muslin feedback: "take 1.5 cm out at the centre back neckline tapering to zero at the waist". This is a wedge, and it must be easy to draw.

---

## Stage 5: Adding or modifying allowances and making design changes

**What's happening.** Many European and indie patterns come *without* seam allowances (Burda, many vintage, many drafted blocks). Some come with 1.5 cm, some with 1 cm, some with 5/8 in. (1.6 cm), and some with 6 mm for knits. I may want 2.5 cm on a side seam for fitting room, 4 cm on a hem, 1 cm on a curved neckline and 0 on an edge bound with bias.

Design changes: lengthen a dress into a maxi, add inseam pockets, change a jewel neck to a V, convert a dart to gathers, add a lining from the shell pieces, draft facings from the shell, add a back vent, add a yoke.

**Pain points.**
- Hems on a flared skirt or a tapered trouser need the allowance *mirrored* about the hem line (the "hem fold-up" shape), or the hem will not fold flat. Most software just offsets outward, which is wrong for any non-straight-sided piece.
- Seam allowance corners need correct shaping (mitered/"jogged" corners at darts and at the hem-side seam intersection), or the allowances will not match when sewn.
- Darts need the "dart cap" shape at the seam line so the allowance folds correctly with the dart.
- Facings and linings are derived from the shell but are not copies: a lining is often 1 cm shorter, with a pleat at the centre back. A facing is 6–8 cm wide following the neckline. Interfacing is the facing minus the seam allowance (to reduce bulk), or sometimes the same.

---

## Stage 6: Preparing fabric

**What's happening.** Pre-wash and dry as I will launder the finished item (or steam and dry clean wool). Press. Find the grain: tear the cross-grain or pull a thread, and check whether the fabric is off-grain (skewed or bowed). Identify the right side. Identify nap/pile direction (stroke it: smooth with nap is "down"). Look for flaws: holes, slubs, dye streaks, fold lines that will not press out, and printing defects. Decide on the fold: lengthwise fold selvage to selvage, a partial fold, a crosswise fold, or single layer.

**Where they are.** At the ironing board, then the cutting table, or on the floor for long pieces. Hands constantly busy.

**Fabric specifics.**
- *Knits*: let them relax flat for hours. Never let them hang off the table edge (they will stretch and the cut piece shrinks back). Find the rib (the lengthwise wale) instead of a thread.
- *Slippery fabrics* (charmeuse, chiffon): sandwich with tissue paper, or spray starch; single layer always.
- *Velvet and pile*: never press flat; nap direction everywhere.
- *Leather*: no grain in the woven sense, but there is a stretch direction (the backbone runs the strongest). Hides are irregular, with flaws, brands, thin belly areas and holes. You lay out to avoid them. No pins: weights and tape.
- *Plaids and stripes*: check whether the plaid is even or uneven, and whether the stripes are printed off-grain (common on cheaper fabric; then you choose to follow the print, not the grain).
- *Border prints*: the selvage edge becomes the hem.

**Pain points for projection.**
- Fabric does not lie flat or square on the table. Selvage-to-selvage widths vary along the length. The fold line is not perfectly straight.
- Flaws must be avoided by the lay plan, but I find them only once the fabric is on the table.
- Fabric wider than my table, or longer than my table (always).

---

## Stage 7: Projector setup and calibration

**What's happening (first time).** Mount the projector: on a ceiling mount, a boom arm, a shelf, or a tripod with a mirror. Aim at the table. Deal with keystone distortion (a projector at an angle produces a trapezoid). Focus. Calibrate to true scale: typically by marking corners on a cutting mat or projecting a grid and matching it to the mat lines, then adjusting until a projected 10 cm square measures 10 cm with a ruler everywhere on the table.

**What's happening (each session).** Turn it on. Did anything move? The table got bumped, or the cat got on the shelf. Was the projector heat-shifted (some mounts creep as they warm)? Verify: project a test square or grid and measure it with a ruler. Many people skip this and regret it.

**Where they are.** At the table, on a step stool, reaching up to the projector. Often alone, trying to hold a ruler in place while looking at the laptop.

**Pain points.**
- "My 4 cm grid looks right but my test square is 3 mm off at the corner." Lens distortion and non-planar tables (a warped table, a cutting mat that is not flat, a floor that slopes) produce errors that a simple 4-corner calibration cannot fix.
- The calibration is only as good as how precisely I can click the corners. Clicking on a laptop while looking at the table is awkward.
- The projected image is usually smaller than the table. Short-throw projectors at the right height are expensive.
- Projectors default to "auto keystone", "auto focus" or "eco mode", which silently change the image. Digital zoom on the projector side ruins the calibration.
- Projectors with fan vibration jitter (on a boom arm).
- The laptop's display settings (OS scaling, mirroring vs. extended display, wrong resolution) break pixel-accurate output.
- Fabric thickness: a 1 cm-thick quilt sandwich or a faux fur is closer to the projector than the mat. This is minor at 2 m throw, but it is not nothing, and the focus can go soft.

---

## Stage 8: Layout planning

**What's happening.** Arrange all pieces on a virtual rectangle of my fabric (width × length), respecting grain, fold, nap and cut quantities, with matching if needed, and using as little fabric as possible.

**Where they are.** At the laptop (ideally) or at the table, sliding the projected pieces around.

**Beginner vs. advanced.**
- *Beginners* follow the pattern's printed cutting layout diagram, which assumes a specific width and size.
- *Intermediates* improvise to save fabric ("If I cut the facing from the scrap next to the sleeve…").
- *Advanced users* handle plaid matching, directional prints, "all pieces one way" for nap, and grain tricks (cutting a yoke cross-grain for a design effect, or a skirt on the bias).
- *Pro/production users* make markers with 85%+ efficiency, with multiple sizes nested together in one marker, and with spreads of multiple plies.
- *Quilters* cut many identical shapes (fussy cut squares, HST triangles), arranged in strips and sub-cuts.
- *Leatherworkers* place pieces on an irregular hide, avoiding flaws and keeping the important pieces on the best part of the hide (the "butt" or "bend").
- *Cosplayers* lay out on foam (EVA) and fabric both, and often on unusual materials (stretch vinyl, worbla).

**Pain points.**
- "Cut 2" means two mirror-image pieces on a double layer. On a single layer you must flip the piece for the second cut. Forgetting to flip produces two left sleeves. This is the second most common cutting error in my classes.
- "Cut 1 on fold" on single-layer fabric means mirroring the piece into a full piece.
- Nap: all pieces must point the same way. A single sleeve rotated 180° on velvet looks like a different colour.
- Plaid matching: horizontal bars must match at side seams, centre front and (ideally) at the sleeve and armhole front notch. Vertical bars must be centred on the centre front and centre back.
- Large motifs: no bullseye placement (a flower on each breast) and a centred motif on the back.
- Small table: the layout is longer than what I can project at once.

---

## Stage 9: Projecting and positioning on fabric

**What's happening.** Fabric is on the table. I project the pattern. I align the projected grainline to the selvage (or the fold) by eye, or by measuring from the selvage at two points along the grainline (the classic "measure both ends of the grainline to the selvage" technique). I shift pieces to avoid a flaw or to catch a motif. I work in sections: project, cut, slide fabric down, re-register, project the next section.

**Where they are.** Standing at the table, often leaning over it, hands on the fabric, smoothing. Laptop off to the side or on a shelf, which means walking back and forth.

**Pain points.**
- Re-registering after moving the fabric is the *main* frustration with projector cutting on a small table. You need a reference: the cut edge, a chalk mark, the selvage, or the fold.
- The projected grainline is a thin line, hard to see on busy fabric, and there's no way to measure "distance from projected line to selvage" except with a physical ruler.
- The fabric shifts when I lean on it.
- My body casts a shadow when I reach into the projection.
- The projector or the table gets bumped mid-session, so the pattern has moved, and I may not notice until I've cut a piece 1 cm off.

---

## Stage 10: Cutting

**What's happening.** Rotary cutter with a mat (fast, accurate, good for straight lines and multiple layers), or shears (better for curves, thick fabric, or when there is no mat). Cutting through the fold, single layer, or a stack. Cutting order: the shell first (most important; best grain), then lining, then interfacing, then underlining or interlining, then pocketing.

**Where they are.** Standing, both hands busy (one holding the fabric flat, one cutting). Head down at the line. The projector is overhead; my head and hands cast shadows.

**Pain points.**
- "Black lines disappear on navy wool." "White lines disappear on white cotton." Busy prints hide every colour.
- Shadows from my hand and the rotary cutter hide the line *exactly where I'm cutting*.
- Cutting on the line vs. outside it: with 1.5 cm allowances included, cutting 1 mm outside on every edge is fine. With 6 mm knit allowances, accuracy matters more.
- I need to see notch positions while cutting (to cut the notch out, or to snip in), and I need to see the "cut line" vs. the "seam line" clearly.
- I cut a piece and then realize it should have been "cut 2". Or I cut all pieces from shell, then go to cut the lining and the software is still showing shell-only pieces.
- I need to switch the display without touching the laptop: my hands are holding a rotary cutter, or are covered in chalk.
- For multiple layers: the bottom layer shifts. The projection only shows the top.

---

## Stage 11: Transferring markings

**What's happening.** Mark notches (snip 3–5 mm into the seam allowance, or a triangle notch outward), dots (tailor's tacks, chalk, awl hole, pen), dart legs and points, pleat and tuck lines, buttonhole positions, pocket placements, centre front, fold lines, hem lines, roll lines on lapels, and ease points.

**Where they are.** At the table, chalk or pen in hand, piece still lying in the projection (ideally) or flipped to the wrong side (problem!).

**Pain points.**
- Marking is on the *wrong side* for most fabrics, so I need the projection to show where marks go after I flip the piece over. That means the image must be mirrored for the flipped piece.
- On a double layer, the bottom layer is unmarked. Traditionally: tailor's tacks through both, or tracing paper and a wheel.
- Marks are small (a dot 3 mm across) and hard to see on fabric.
- Some marks are needed on the right side (pocket placements on a front, buttonhole positions). Those must use a removable method (thread tracing, a heat-erase pen tested first).
- Beginners do not know which marks matter and skip all of them, then cannot assemble the garment.

---

## Stage 12: Labeling, tracking and organizing cut pieces

**What's happening.** As each piece is cut: pin a label or apply masking tape with the piece name and number ("Front – shell – 2 of 2"), mark the right side (chalk "X" or tape), mark the top edge of directional fabric, stack by sewing order or bundle.

**Pain points.**
- Pieces look alike: a front and back side panel; a left and right sleeve (asymmetrical cap); an upper collar and under collar; a lining back and lining front.
- Forgetting to cut a piece (the "self-drafted rectangle" problem, interfacing for one facing but not the other).
- In production: bundle tickets, shade sorting (pieces from different dye lots or ends of a roll can vary in colour; they must not be mixed in one garment).
- Losing track over a multi-day cutting session.

---

## Stage 13: Handoff to sewing

**What's happening.** Fuse interfacing (it shrinks slightly, so pros block-fuse then re-cut). Staystitch curved edges before handling them (necklines, armholes). Sort pieces into the order of construction. Reference the instructions.

**Pain points.**
- "The facing is 4 mm smaller than the neckline because the interfacing shrank."
- Re-cutting a block-fused piece requires projecting just that piece again, aligned onto an irregular fused rectangle.
- The sewing instructions are in a separate PDF; reference to piece names doesn't match.

---

## Stage 14: After the project

**What's happening.** Note what worked: "Took 1 cm off the shoulder; next time do it on the pattern." Save the layout for the next time I make it in the same fabric width. Save the altered pattern as a new version. Reuse in another fabric: "Same pattern, this time in a plaid, so redo the layout."

**Pain points.**
- Notes scribbled on the paper pattern are lost in a PDF world.
- Multiple versions of the same pattern ("V2 with FBA", "V3 with FBA and shorter") get confused.
- Re-cutting a single replacement piece (I botched a sleeve) means finding the exact layout and fabric again.

---

## Additional stages that real practice demands

### Stage 6.5: Setting up the cutting space

For people with limited space this is a stage of its own. Clear the dining table, put the cutting mat down, position the projector (if it isn't permanently mounted), and plug in. Floor cutters kneel on a rug. People with limited mobility may cut seated at a lower table and may need the projection area to match their reach (no more than about 60 cm deep from the edge).

### Stage 10.5: Cutting secondary materials

This is the shell vs. lining vs. interfacing vs. underlining vs. pocketing pass. Each material has its own width, grain behaviour and piece subset. The software must make this a deliberate step, not an afterthought.

### Stage 10.6: The "oops" recovery

Re-cutting a ruined piece; cutting a replacement from scraps; recutting after a flaw is discovered post-cut. This happens on *most* projects.



---

# B. Feature Wish List

**Priority key:**
- **Must-have**: core to cutting correctly and safely.
- **High value**: big gains in time, fabric or accuracy.
- **Nice-to-have**: real but smaller wins.
- **Moonshot**: hard, but would change the craft.

**Audience key:** Beg = beginner, Int = intermediate, Adv = advanced, Pro = professional/production. Niches are named explicitly.

---

## B1. Project setup and pattern intake

**PRJ-01: Project container**
- *What it does:* Groups everything for one make in a single place: the pattern file(s), chosen size(s), alterations, fabric profiles, layouts, cut-tracking state and notes.
- *Who benefits:* All users. Essential for anyone who cuts over more than one session.
- *Why it matters:* I cut the shell on Saturday and the lining on Wednesday. On Wednesday I need everything exactly as I left it, without reconstructing which layers were on and which size I blended.
- *Priority:* Must-have
- *Notes:* Autosave continuously. Reopening a project must restore the exact display state, including the layout position, the hidden pieces and the current section of the fabric.

**PRJ-02: Yardage estimator from real pieces**
- *What it does:* Given my selected size(s), alterations, fabric width, fold choice and nap/matching constraints, it computes the length of fabric needed by doing an actual (auto or manual) layout.
- *Who benefits:* Beg (buying the right amount); Int/Adv (stash shopping, modified patterns); costumers on a budget.
- *Why it matters:* I'm in the fabric store, or in front of my stash shelf, and the envelope chart does not cover 112 cm fabric, my lengthened skirt or plaid matching.
- *Priority:* High value
- *Notes:* Show the answer as a range with a recommended buffer (for example, "1.85 m minimum; buy 2.1 m"). Add a repeat allowance for matching. Account for shrinkage: let me enter "this fabric shrinks 5% lengthwise" from my pre-wash test. Must work on a phone.

**PRJ-03: "Will it fit my piece?" stash check**
- *What it does:* I enter the dimensions of a remnant (or an irregular shape traced from a photo) and it tries to fit the selected pieces into it.
- *Who benefits:* Int/Adv; zero-waste sewists; quilters; bag makers using offcuts; leatherworkers with scrap hides.
- *Why it matters:* "Can I get this top out of the 1.3 m left over from my dress?" Today I lay out paper on the floor to find out.
- *Priority:* High value
- *Notes:* Allow it to report a near-miss with the culprit ("fits if you cut the back facing from contrast, or piece the back neck facing at CB").

**PRJ-04: Cutting list and piece inventory**
- *What it does:* Builds a definitive list of every piece to be cut, per material: piece name, quantity, mirrored or not, on fold or not, and which material (shell, lining, interfacing, contrast, pocketing).
- *Who benefits:* All users; especially Beg and anyone doing lined/tailored garments.
- *Why it matters:* The instruction sheet says "Interfacing: cut 1 each of 3, 5, 9". I forget piece 9 every time.
- *Priority:* Must-have
- *Notes:* Pre-fill from DXF/pattern metadata where available, editable by me. Include pieces given only as dimensions (see IMP-08).

**PRJ-05: Pattern library with versions**
- *What it does:* A searchable library of my patterns with thumbnails, tags (designer, garment type, fabric type) and version history ("original", "with my standard adjustments", "after muslin 2").
- *Who benefits:* Int/Adv/Pro; costumers with large archives.
- *Why it matters:* I have 300 PDFs in a Downloads folder named "pattern_final_v2_A0.pdf".
- *Priority:* High value
- *Notes:* Versions should be non-destructive and diff-able ("what changed between V2 and V3?").

---

## B2. Measurements and sizing

**SIZE-01: Single-size isolation and highlight**
- *What it does:* Shows only my size (or blended size line) in a bold, clear line; other sizes are hidden or ghosted at very low contrast.
- *Who benefits:* All users; this is the main reason beginners cut wrong.
- *Why it matters:* "I can't tell which size line I'm on when the sizes nest 4 mm apart." Solving this alone prevents a huge class of ruined cuts.
- *Priority:* Must-have
- *Notes:* Works for layered PDFs (layer selection), single-layer PDFs (select a line by colour or dash pattern, see IMP-03), and DXF with grade rules. A "ghost other sizes" toggle is useful for blending checks, but default to *hidden* during cutting.

**SIZE-02: Size blending tool**
- *What it does:* Lets me pick different sizes at defined zones (bust/waist/hip; shoulder/bust) and generates a smooth blended line between them, transitioning over a distance I control.
- *Who benefits:* Int (core skill); Beg (with guidance).
- *Why it matters:* Drawing a smooth transition from a 12 bust to a 16 hip across nested lines by hand is error-prone. Beginners make a jagged step.
- *Priority:* High value
- *Notes:* Must blend corresponding pieces consistently (front and back side seam blended identically, so the seams still match in length). Show the resulting side seam length difference between front and back. Notches must move with the blend.

**SIZE-03: Measurement profiles**
- *What it does:* Stores body measurements for me and for others (family, clients, actors), with the date taken.
- *Who benefits:* Int/Adv; costumers (whole casts); made-to-measure pros.
- *Why it matters:* A costume shop has 30 actors. Measurements change; the date matters.
- *Priority:* Nice-to-have
- *Notes:* Must be private, local-first, and exportable. Never upload body measurements without explicit consent.

**SIZE-04: Size recommendation with ease shown**
- *What it does:* Compares my measurements to the size chart *and* to finished garment measurements (provided or computed), and shows ease per zone ("at size 14: +6 cm bust ease, +2 cm waist, +8 cm hip").
- *Who benefits:* Beg (they do not understand ease); Int (sanity check).
- *Why it matters:* Beginners choose their RTW size and the garment is either a tent or will not close.
- *Priority:* High value
- *Notes:* Advise; never auto-select. Explain high bust vs. full bust for the cup size the pattern is drafted for, if the designer specifies it.

**SIZE-05: Flat pattern measuring tool**
- *What it does:* Measures along a line or curve on the pattern, *net of seam allowance*, subtracting dart intakes, and doubling for fold pieces, so I get the true finished circumference at bust, waist, hip, bicep and so on.
- *Who benefits:* Int/Adv/Pro.
- *Why it matters:* Measuring flat patterns is the most reliable way to choose a size and check ease, but on paper it takes 20 minutes and a calculator.
- *Priority:* High value
- *Notes:* Also needed: seam-length walking (see EDIT-06). Measure along the seam line, not the cut line. Allow me to measure across several pieces in one operation (front + side front + back + side back at the waist line).

---

## B3. Import and file preparation

**IMP-01: Robust PDF import with layer control**
- *What it does:* Imports PDFs (projector, A0, copyshop, tiled) and exposes all layers with toggle controls, remembering my layer choices per pattern.
- *Who benefits:* All users; the bread and butter of indie patterns.
- *Why it matters:* Most indie patterns arrive this way. If import is flaky, nothing else matters.
- *Priority:* Must-have
- *Notes:* Must use the PDF's physical units (points, with UserUnit if present), *never* a rasterized "fit to screen". Handle page boxes correctly (MediaBox vs. CropBox vs. TrimBox; I have seen these differ in the wild). Show me the detected page size so I can sanity-check it ("A0: 841 × 1189 mm").

**IMP-02: Tiled page assembly**
- *What it does:* Assembles letter/A4 tiled pages into a continuous pattern, using the page grid info or the registration marks, trimming overlap automatically and letting me fix misalignment.
- *Who benefits:* Everyone stuck with a pattern that ships without a projector or A0 file (common with older or budget patterns).
- *Why it matters:* Tiling by hand in a graphics program takes an hour and introduces errors.
- *Priority:* High value
- *Notes:* Detect the tiling layout (rows × columns) from the page key. Allow manual nudging with visual verification of the joins (lines must continue without a step). Flag any join where a line does not continue cleanly.

**IMP-03: Line-by-style isolation for non-layered files**
- *What it does:* In a PDF with all sizes in one layer, lets me click a line and say "show only lines like this", by colour, dash pattern or stroke width.
- *Who benefits:* All users with non-layered multisize PDFs (including many older and budget patterns).
- *Why it matters:* Without layers, the projected image is a spaghetti of 10 size lines.
- *Priority:* High value
- *Notes:* Common text and grainline/notch markings should stay visible. Let me fix mistakes by clicking a segment to add/remove it from my selection.

**IMP-04: CAD format import (DXF-AAMA/ASTM, SVG, HPGL/PLT)**
- *What it does:* Imports industry pattern formats with piece names, grainlines, notches, drill holes, internal lines, cut quantities, and sizes from grade rules.
- *Who benefits:* Adv/Pro; small-batch producers; users of Seamly2D/Valentina, CLO, Gerber, Lectra, Optitex exports.
- *Why it matters:* Pros work in CAD. Converting to PDF to project throws away the piece metadata (and sometimes the scale).
- *Priority:* High value (Must-have for Pro)
- *Notes:* Handle unit ambiguity explicitly: DXF $INSUNITS, and SVG px at 90 vs. 96 vs. 72 dpi. Always ask or show the computed real size of a known feature before accepting. Map AAMA layer numbers (1 = boundary, 4 = turn points/notches, 7 = grainline, 13 = drill holes, 14 = sew lines, etc.) properly.

**IMP-05: Scale check on import**
- *What it does:* Finds the test square (or asks me to point at one), measures it in the file, and reports whether the file is true scale before I go anywhere near the projector.
- *Who benefits:* All users.
- *Why it matters:* I want to know if an error is the file's fault or the projector's. Scale errors stack.
- *Priority:* Must-have
- *Notes:* If no test square exists, offer a known-dimension check ("this grainline says 40 cm; measure it"). Warn loudly if the file appears to be scaled (e.g., the test square is 97% of the stated size). Never auto-correct silently; offer the correction with the factor shown.

**IMP-06: Digitize from photo with perspective and lens correction**
- *What it does:* Takes one or several photos of a physical pattern on a reference surface (a cutting mat grid, a printed calibration sheet with fiducial markers), corrects perspective and lens distortion, and outputs a true-scale image or traced vector.
- *Who benefits:* Users of tissue, vintage, rub-off and magazine patterns; costumers working from historical originals.
- *Why it matters:* Tracing paper patterns onto other paper is the main barrier to projecting commercial and vintage patterns.
- *Priority:* High value
- *Notes:* Must report its *estimated accuracy* ("±1.5 mm over the piece"). Allow stitching several photos of a large piece. A printed marker sheet (ArUco/AprilTag-style) under the tissue gives far better results than a mat grid; support both. Warn when the tissue is not flat (wrinkles detected).

**IMP-07: Line tracing and cleanup**
- *What it does:* Converts a raster image (photo or scan) into clean vector outlines, with tools to pick one outline from overlapping lines (the magazine-sheet problem), smooth curves, straighten straight lines, and mark notches and grainlines.
- *Who benefits:* Magazine pattern users (Burda, Ottobre); vintage; rub-offs; self-drafted paper patterns.
- *Why it matters:* Picking one piece out of a magazine sheet is notoriously hard; most people trace by hand with a highlighter first.
- *Priority:* Nice-to-have (High value for magazine users)
- *Notes:* A "follow this line through crossings" mode (click a start point and follow the same colour/dash) helps. Let me draw over the photo by hand with snapping as a fallback.

**IMP-08: Dimension-only pieces (rectangles, strips, circles)**
- *What it does:* Lets me add pieces described only by dimensions ("waistband 8 × 76 cm, cut 1 on fold"; "bias strips 4 cm wide, total 1.8 m"; "circle skirt waist radius 11.5 cm") as real pieces.
- *Who benefits:* All users; quilters; bag makers; anyone whose pattern says "cut a rectangle".
- *Why it matters:* These are the pieces that get forgotten, or measured wrongly with a tape on the fabric.
- *Priority:* Must-have
- *Notes:* For bias strips: generate the strips at 45° to grain and total the length, including seam joins. For circle and half-circle skirts: compute the waist radius from the waist measurement.

**IMP-09: Piece metadata editor**
- *What it does:* For each piece: name, number, grainline, fold line, cut quantity per material, mirror rules, nap requirement, notes. Text from the pattern can be OCR'd to pre-fill.
- *Who benefits:* All users.
- *Why it matters:* Everything downstream (layout, cut tracking, labels) depends on this information.
- *Priority:* Must-have
- *Notes:* Make the grainline a true object, not just a drawn line. Ask me to confirm it for each piece in digitized patterns.

**IMP-10: Piece separation from full pages**
- *What it does:* Splits a page (A0, assembled tiles) into individual pieces that can be moved independently, by detecting closed outlines or by me lassoing them.
- *Who benefits:* All users; required for any layout work.
- *Why it matters:* A0 pages have 4–8 pieces packed for paper efficiency, not fabric layout.
- *Priority:* Must-have
- *Notes:* Pieces that span two A0 pages (common for long skirt panels) need joining. Some PDFs intentionally overlap pieces to save paper; I need to be able to separate them.

**IMP-11: Instruction document attachment**
- *What it does:* Stores the instruction PDF with the project, linked to pieces where possible.
- *Who benefits:* All users; especially Beg.
- *Why it matters:* "Which piece is #7?" while standing at the table.
- *Priority:* Nice-to-have

---

## B4. Pattern editing: fit, allowances and design

**EDIT-01: Seam allowance manager**
- *What it does:* Add, remove or change seam allowance per edge (not just per piece), from a net (no-allowance) pattern or by first removing the existing allowance.
- *Who benefits:* All users; essential for Burda, vintage, European and self-drafted patterns; Adv for fitting allowances.
- *Why it matters:* "I want 2.5 cm on the side seams for fitting, 1 cm on the neckline, 4 cm on the hem, 0 on the bound armhole."
- *Priority:* Must-have
- *Notes:* Correct corner treatment is critical: mirrored ("folded back") hem allowances, jogged/mitered corners at seam intersections, and dart caps at the cut line. Naive offsets are *wrong* and will be noticed by experienced users instantly. Show the seam line (stitching line) and the cut line distinctly, with a choice to project either or both.

**EDIT-02: Standard alterations toolkit**
- *What it does:* Guided tools for common adjustments: lengthen/shorten (at the lengthen/shorten line, with seam re-truing), FBA/SBA (Y-method, pivot-and-slide), swayback, broad/narrow back, forward shoulder, sloped/square shoulder, full bicep, full/flat seat, full/thin thigh, rounded back, protruding abdomen.
- *Who benefits:* Int (repetitive adjustments); Beg (guided and safe).
- *Why it matters:* These adjustments take 30–60 minutes per pattern on paper and are done every time.
- *Priority:* High value
- *Notes:* Each alteration must say which other pieces it affects and offer to apply the matching change (lengthen the bodice → also lengthen the facing and lining). Must re-true seams and move notches. Show before/after overlays.

**EDIT-03: Slash-and-spread, pivot, and dart manipulation**
- *What it does:* Freeform tools to cut a piece along a line, spread or overlap it by a hinge point, rotate darts to a new position, close darts, and convert darts to gathers or seams.
- *Who benefits:* Adv/Pro; costumers; drafters.
- *Why it matters:* This is how patternmakers think. Tools that mimic paper manipulation are intuitive for us.
- *Priority:* Nice-to-have (High value for Adv/Pro)
- *Notes:* Paper patternmaking metaphors (hinge, slash, spread, tape in a gap) beat CAD-speak.

**EDIT-04: My standard adjustments as a reusable recipe**
- *What it does:* Saves my usual alterations as a recipe ("lengthen bodice 2 cm, swayback 1.5 cm, forward shoulder 1 cm, FBA 2.5 cm") that I can apply to a new pattern with guided placement.
- *Who benefits:* Int/Adv.
- *Why it matters:* I do the same 4 adjustments to every pattern; I want them applied in 5 minutes.
- *Priority:* High value
- *Notes:* Recipes cannot be fully automatic (every draft is different), so the software should walk me through placing each alteration line, prefilled with my amounts.

**EDIT-05: Muslin/toile feedback mode**
- *What it does:* Lets me enter alterations as I'd pin them on a muslin ("pinch out 1.5 cm at the CB neck tapering to 0 at the waist"; "add 1 cm at the side seam at the hip").
- *Who benefits:* Int/Adv; costumers doing fittings.
- *Why it matters:* The bridge from what I pinned on my body to the pattern change is where most fitting knowledge lives.
- *Priority:* Nice-to-have

**EDIT-06: Seam walking and notch matching check**
- *What it does:* Compares the lengths of seams that will be sewn together (front and back side seams, sleeve cap vs. armhole, collar vs. neckline) and reports the difference and the ease distribution between notches.
- *Who benefits:* Int/Adv/Pro; anyone who has altered or blended.
- *Why it matters:* After an FBA or a blend, the side seams no longer match, and I find out at the sewing machine.
- *Priority:* High value
- *Notes:* Sleeve cap ease is *intentional* (typically 1–4 cm depending on fabric and style). Report it; don't flag it as an error. Let me define seam pairs once per pattern.

**EDIT-07: Derived pieces: lining, facing, interfacing**
- *What it does:* Creates a lining from shell pieces (with options: shorter hem, CB pleat, remove facing area), facings (a width I set, following the edge), and interfacing pieces (facing minus allowance, or identical).
- *Who benefits:* Int/Adv; tailors; bag makers.
- *Why it matters:* Patterns often omit a lining. Drafting one is mechanical but fiddly.
- *Priority:* High value
- *Notes:* Derived pieces must stay linked to their parent. If I alter the shell, the software should flag the lining as needing an update (or update it, with confirmation).

**EDIT-08: Design changes (length, neckline, pockets)**
- *What it does:* Simple tools to lengthen hems along the hem curve, redraw a neckline (with the facing updating too), add an inseam pocket to a side seam, add a patch pocket, add a CB vent.
- *Who benefits:* Int/Adv; pattern hackers.
- *Why it matters:* Pattern hacking is a big part of modern sewing. Each hack is drawing plus truing plus updating related pieces.
- *Priority:* Nice-to-have

**EDIT-09: Grading tools**
- *What it does:* Grades a base piece to other sizes using grade rules per point (x/y deltas), or proportional grading as an approximation.
- *Who benefits:* Pro; costume shops; indie designers; people with single-size vintage patterns.
- *Why it matters:* Vintage patterns come in one size. Small-batch producers need a size run.
- *Priority:* Nice-to-have (Moonshot for automatic grading)
- *Notes:* Proportional scaling is *not* grading and must never be presented as such. Scaling a size 12 to 110% gives a giant with 4 cm wide shoulders on a 10 cm dart. If offered as a quick hack, it must be clearly labelled as such.

**EDIT-10: Curve and line truing tools**
- *What it does:* Smooths curves across seams (the neckline across front and back shoulder seam; the hem across side seams; the armhole across shoulder and side seam), by aligning pieces at the seam line temporarily.
- *Who benefits:* Adv/Pro; anyone who has altered.
- *Why it matters:* After alterations, the neckline has a point or a dip at the shoulder. On paper I tape the pieces together at the seam line and redraw.
- *Priority:* Nice-to-have

**EDIT-11: Undo, history and non-destructive edits**
- *What it does:* Full undo, named checkpoints, and the original pattern always recoverable.
- *Who benefits:* All users.
- *Why it matters:* An alteration gone wrong must never destroy the purchased pattern.
- *Priority:* Must-have

---

## B5. Fabric profiles and preparation

**FAB-01: Fabric profile**
- *What it does:* Records each fabric: name/photo, usable width (selvage to selvage *minus* unusable selvage), length available, fold type, nap/directional (yes/no and which way), repeat size (horizontal and vertical) and type (straight, half-drop), stretch direction and percentage, right-side notes, shrinkage after test.
- *Who benefits:* All users.
- *Why it matters:* Layout, matching, nap and yardage all depend on this information.
- *Priority:* Must-have
- *Notes:* Let me measure the actual usable width at the table (see POS-04). Fabric is never exactly the advertised width.

**FAB-02: Flaw mapping**
- *What it does:* I mark flaws on the fabric (a slub, a hole, a dye spot, a fold line that won't press out) with a tap at the table or a pointer, and the layout avoids them.
- *Who benefits:* All users; essential for leather (hides are full of brands, scars and thin areas); costumers working with vintage fabric.
- *Why it matters:* I find a flaw after the layout is done, then I have to shuffle pieces and hope.
- *Priority:* High value (Must-have for leather)
- *Notes:* Allow categories: "avoid completely", "OK for hidden pieces (facings, pocketing, under collar)". Leatherworkers think in quality zones; support that.

**FAB-03: Fabric outline capture (irregular shapes)**
- *What it does:* Captures the actual outline of the fabric or hide on the table via camera or by tracing with a pointer, so the layout uses the real shape.
- *Who benefits:* Leatherworkers; anyone cutting remnants; zero-waste sewists.
- *Why it matters:* Hides are not rectangles. Remnants are not rectangles.
- *Priority:* High value (Must-have for leather)

**FAB-04: Off-grain and skewed fabric handling**
- *What it does:* Lets me tell the software that the print or weave is skewed relative to the selvage (or that the fabric is bowed), and choose whether to align pieces to the true grain or to the print.
- *Who benefits:* Adv; plaid/stripe sewists.
- *Why it matters:* Cheaper prints are often printed off-grain. Following the grain makes the stripes slope; following the print makes the garment twist. Experienced sewists make this call per project.
- *Priority:* Nice-to-have
- *Notes:* Projecting a long straight line along a thread line (or a weft line across) helps detect skew in the first place (see CAL-08 reference lines).

**FAB-05: Fabric shrinkage compensation**
- *What it does:* Applies a known shrinkage factor separately in length and width to pieces cut from unwashed fabric (when pre-washing is not possible, for example on some wool coatings or fabrics for specific costume effects).
- *Who benefits:* Adv/Pro; costume shops; production with fabric that will be washed after construction (garment-dyed).
- *Why it matters:* Garment-washed denim and wovens that will be washed after construction.
- *Priority:* Nice-to-have
- *Notes:* This is a deliberate, visible, per-fabric scale factor. It must be displayed on screen at all times when active, and must never be confused with calibration.

---

## B6. Physical setup and calibration

**CAL-01: Guided calibration wizard**
- *What it does:* Walks me through mounting, focus, aspect, keystone, scale and verification steps in order, with clear checks at each step.
- *Who benefits:* Beg (first-time setup); everyone after moving the projector.
- *Why it matters:* First setup is where people give up on projectors. Each step has a common trap (auto keystone on, wrong resolution, OS scaling).
- *Priority:* Must-have
- *Notes:* Include pre-flight checks: "turn off auto-keystone, digital zoom, eco mode, and any 'smart' image adjustments on your projector"; "set display resolution to native"; "is the output in extended mode at 100% OS scaling?" Detect mismatches where possible.

**CAL-02: Multi-point warp calibration**
- *What it does:* Corrects keystone *and* lens distortion *and* table non-flatness by calibrating against many points (a grid of 9, 16, 25 or more), not just 4 corners.
- *Who benefits:* All users; necessary for accuracy at the edges of the projection.
- *Why it matters:* "My test square is right in the centre but 3 mm off at the corner." Four-corner homography can't fix barrel distortion or a sagging table.
- *Priority:* Must-have
- *Notes:* Use the cutting mat grid as the reference (most people have a 60 × 90 cm or larger mat with a 1 in./1 cm grid). Report residual error per point after calibration ("max error 0.8 mm at the top-left").

**CAL-03: Camera-assisted calibration**
- *What it does:* Uses a webcam or phone camera to observe the projected pattern and a physical reference (mat, printed markers) and computes the calibration automatically.
- *Who benefits:* All users; especially those with limited mobility or low vision (no clicking on tiny corners).
- *Why it matters:* Manual corner-clicking is slow, imprecise and requires walking between laptop and table.
- *Priority:* High value
- *Notes:* The camera itself must be calibrated (or use reference markers in the scene so its own distortion doesn't matter). Must still produce a verification step that I check with a physical ruler (see CAL-04). Never present camera calibration as infallible.

**CAL-04: Verification overlay (ruler check)**
- *What it does:* Projects measurable test features anywhere on the table: a 10 cm (or 4 in.) square with crosshairs, a 50 cm line, a long ruler with tick marks, and a full-table grid at a chosen spacing, so I can lay a physical ruler on them and verify.
- *Who benefits:* All users.
- *Why it matters:* Trust. A 1% error ruins a garment. I need to see for myself that a 50 cm line is 50 cm *at the corner of the table where I'm about to cut the sleeve*.
- *Priority:* Must-have
- *Notes:* Make the test square movable and quick to summon (one button or a remote). Include a long-diagonal check: diagonals reveal shear and keystone errors that a square edge hides. Thin, high-contrast lines with tick marks at 1 mm resolution.

**CAL-05: Calibration drift detection**
- *What it does:* Detects whether the projector or the table has moved since calibration, using fixed physical reference markers (stickers on the table edge or mat corners) and either a camera or a quick visual check.
- *Who benefits:* All users; especially anyone with pets, kids, a shared table or a boom arm.
- *Why it matters:* "I bumped the table, and now everything is 4 mm off. I cut two pieces before I noticed."
- *Priority:* Must-have (visual), High value (automatic)
- *Notes:* The simplest version: project small crosshairs on 3–4 permanent reference marks on the table/mat, so I can see in one glance whether they still line up. Automatic version: camera watches the markers and warns (sound and visual) if drift exceeds a threshold. On drift, offer quick re-registration (a 4-point re-fit using the previous calibration as a start), not a full redo.

**CAL-06: Saved calibration profiles**
- *What it does:* Stores multiple setups (dining table, floor, studio table; cutting mat vs. bare table; different projector heights) and lets me switch between them, with a verification prompt on each switch.
- *Who benefits:* Users with limited space; teachers; people who set up and take down.
- *Why it matters:* I cut on the dining table on weekdays and the floor on weekends.
- *Priority:* High value
- *Notes:* Each profile should store the date of last verification and show it.

**CAL-07: Material thickness compensation**
- *What it does:* Compensates for the height of the material above the calibration surface (thick foam, quilt sandwich, faux fur, a stack of 20 plies).
- *Who benefits:* Cosplayers (EVA foam), quilters, production (stacks), leatherworkers (thick hides).
- *Why it matters:* A small but real scale and position error, especially away from the optical centre.
- *Priority:* Nice-to-have
- *Notes:* Needs throw distance known (can be derived from calibration at two heights). Show the computed correction rather than doing it silently.

**CAL-08: Reference lines and table guides**
- *What it does:* Projects persistent, configurable guide lines: a "selvage line" parallel to the table edge, a centre fold line, a grid, a ruler along any edge.
- *Who benefits:* All users.
- *Why it matters:* Aligning the fabric itself to something before projecting pieces. Projecting a straight line along a thread helps me check the grain.
- *Priority:* High value

**CAL-09: Multi-projector tiling**
- *What it does:* Combines two or more projectors (with edge blending) to cover a larger table.
- *Who benefits:* Pro/production; costume shops with long tables; serious hobbyists.
- *Why it matters:* A single projector covers about 1 m × 1.5 m at a practical height. Long skirt panels and production markers are 2–3 m+.
- *Priority:* Moonshot
- *Notes:* Seams between projectors must be continuous within 0.5 mm, or users will distrust everything near the seam.

**CAL-10: Display output integrity checks**
- *What it does:* Detects and warns about anything that will break pixel-accurate output: OS display scaling, non-native resolution, the projector window not being full-screen, mirrored rather than extended display, and changes in output resolution since calibration.
- *Who benefits:* All users.
- *Why it matters:* An OS update or a plugged-in monitor silently changes the display, and my "calibrated" projection is now 1.25× off.
- *Priority:* Must-have
- *Notes:* If anything changed since calibration, block cutting mode until re-verified (with a clear reason, and an override that is logged).

---

## B7. Display and visibility on fabric

**DISP-01: Line colour, width and style control**
- *What it does:* Lets me choose the line colour, width, and style for the cut line, seam line, and markings separately, with quick presets.
- *Who benefits:* All users.
- *Why it matters:* "Black lines disappear on navy wool." Colour choice is a must to see lines on varied fabrics.
- *Priority:* Must-have
- *Notes:* Note: projected "black" is just the *absence* of light. On dark fabrics you need *bright* lines on a dark background; on light fabrics, dark lines on a dimmed or coloured background. Offer good defaults that experienced users can override.

**DISP-02: Inverted / "dark field" mode**
- *What it does:* Projects a black (no light) background with bright lines, or the reverse: lights the fabric and makes the lines dark.
- *Who benefits:* All users; essential on dark fabrics.
- *Why it matters:* Lighting the whole table makes everything washed out. Projecting only the lines makes them glow even on navy wool.
- *Priority:* Must-have
- *Notes:* Dark-field is the default most experienced projector cutters land on. Also consider "fill the piece interior lightly, keep outside dark", which makes the piece *shape* readable at a glance, not just the line.

**DISP-03: Fabric-adaptive contrast**
- *What it does:* Suggests (or, with a camera, picks) a line colour that best contrasts with the fabric under the projector, and a line style that stands out against busy prints (for example, a double line: thin bright core with dark halo).
- *Who benefits:* All users; low-vision users.
- *Why it matters:* Busy prints swallow every single-colour line.
- *Priority:* High value
- *Notes:* Halo/outlined lines are the single best trick for busy prints. Animated "marching ants" lines are another option (motion is visible where colour is not) but are fatiguing; make it optional.

**DISP-04: Cut line vs. seam line display**
- *What it does:* Shows the cut line and the seam (stitching) line in distinct styles; lets me show only one, or both.
- *Who benefits:* All users; Adv tailors (who cut with wider allowances and thread-trace the seam line).
- *Why it matters:* Confusing the seam line with the cut line removes the seam allowance. Classic beginner error.
- *Priority:* Must-have
- *Notes:* Strongly distinct by default: solid bright cut line; thinner dashed seam line.

**DISP-05: Large, legible on-fabric labels**
- *What it does:* Projects the piece name, number, size, cut quantity, and material, large enough to read standing at the table, placed inside the piece where it doesn't cover lines.
- *Who benefits:* All users; especially low vision and beginners.
- *Why it matters:* The tiny pattern text is unreadable on fabric, and I need to know "this is the BACK, cut 1 on fold, size 14".
- *Priority:* Must-have
- *Notes:* Text must always read the right way up for *me* regardless of piece rotation (or at least be configurable). Show "(mirrored)" when a piece is flipped.

**DISP-06: Grainline and fold emphasis**
- *What it does:* Displays the grainline as a long, high-visibility line (extended across the full piece or beyond it to the selvage), with arrowheads indicating nap/direction, and the fold line as a distinct pattern.
- *Who benefits:* All users.
- *Why it matters:* Aligning grain is what makes a garment hang right. A short arrow in the middle of the piece is too small to align against a selvage 30 cm away.
- *Priority:* Must-have
- *Notes:* Optional extension to the selvage line, with the measured distance shown at both ends (see POS-02). Must never be hidden in cutting mode. Arrow direction matters for nap.

**DISP-07: Focus mode: one piece at a time**
- *What it does:* Dims or hides all pieces except the one I am cutting now; next/previous piece steps through them in cutting order.
- *Who benefits:* All users; beginners; people with attention or vision challenges.
- *Why it matters:* Overlapping or adjacent piece outlines confuse which line I'm following.
- *Priority:* High value

**DISP-08: Shadow mitigation**
- *What it does:* Reduces the problem of hands and tools casting shadows over the line I'm cutting: for example, thicker lines near the cutting area, extending lines visibly past corners, or (with multiple projectors) projecting from two angles.
- *Who benefits:* All users.
- *Why it matters:* My hand shadow hides the line exactly where the rotary blade is.
- *Priority:* Nice-to-have (Moonshot for multi-angle)
- *Notes:* A practical trick: show tick marks perpendicular to the cut line along its length, which remain visible on either side of my hand and let me project where the line goes.

**DISP-09: Brightness and low-light modes**
- *What it does:* Lets me adjust output brightness and background levels for room lighting, and offers a low-glare mode for long sessions.
- *Who benefits:* All users; light-sensitive users.
- *Why it matters:* Bright white backgrounds are blinding in a dark room, and the room has to be somewhat dark for projection.
- *Priority:* Nice-to-have

**DISP-10: Show marking symbols clearly**
- *What it does:* Displays notches, dots, buttonholes, darts, pleats, placement lines as clear, scaled-up symbols (where scale doesn't matter) while keeping their *position* exact.
- *Who benefits:* All users.
- *Why it matters:* A 3 mm dot is invisible projected on tweed. A bold target crosshair at the same location is not.
- *Priority:* High value
- *Notes:* Position must be exact (crosshair centre on the mark). Don't scale geometry that matters (dart legs must be exact).

---

## B8. Layout planning

**LAY-01: Virtual fabric layout**
- *What it does:* A layout canvas the size of my fabric (width × length, single, folded or partially folded) where I arrange pieces with grain constraints, see used length, and check for overlaps.
- *Who benefits:* All users.
- *Why it matters:* This is the core reason to use software for layout instead of guessing.
- *Priority:* Must-have
- *Notes:* Overlap detection is a must. Show length used and efficiency. Snap-to-fold for fold pieces. Pieces constrained to the grainline by default, with explicit override for small rotations (production tolerance, typically ±1–2°) and for bias.

**LAY-02: Cut quantity and mirroring logic**
- *What it does:* Handles "cut 2", "cut 1 pair", "cut 1 on fold", "cut 4 (2 pairs)", single vs. double layer automatically: on a single layer, it generates the mirrored copy; on a fold, it shows the piece once and tells me it gives a pair.
- *Who benefits:* All users; this is where beginners and fatigued experts both fail.
- *Why it matters:* "Two left sleeves." "I cut the back on a fold of a single layer and got half a back."
- *Priority:* Must-have
- *Notes:* Make mirrored copies visually obvious (e.g., label "Sleeve – L" and "Sleeve – R (mirrored)"). For pieces cut on fold on single-layer fabric, offer to unfold the piece into its full shape.

**LAY-03: Nap and direction enforcement**
- *What it does:* When a fabric is marked directional, all pieces' "up" arrows are locked to the same direction; rotations of 180° are blocked unless explicitly overridden.
- *Who benefits:* All users with velvet, corduroy, faux fur, satin, directional prints.
- *Why it matters:* A single upside-down piece on velvet ruins the garment.
- *Priority:* Must-have

**LAY-04: Auto-nesting**
- *What it does:* Arranges pieces automatically to minimize fabric length, respecting grain, nap, fold, flaws, and matching constraints, with a manual adjust afterwards.
- *Who benefits:* Int/Adv/Pro; production (markers); quilters.
- *Why it matters:* Saves fabric (often 10–20% over an improvised layout) and time.
- *Priority:* High value
- *Notes:* Must respect constraints strictly; results that violate grain to save fabric are worse than useless. Let me lock some pieces in place and nest the rest. Show efficiency %. Leave a "cutting gap" (a few mm between pieces for a rotary blade or shears to pass).

**LAY-05: Plaid and stripe matching**
- *What it does:* Using the fabric's repeat (entered or detected), positions pieces so that matching points (side-seam notches, CF, sleeve front notch) land on the same point in the repeat; shows the repeat grid over the layout.
- *Who benefits:* Adv; tailors; costumers; anyone working with checks.
- *Why it matters:* Matching is the hardest and most fabric-hungry part of layout. Doing it on the table with paper involves tracing the plaid onto the pattern.
- *Priority:* High value
- *Notes:* Need to define matching points per piece (by default, the hem line and notches on side seams). Sleeves match at the front armhole notch, never perfectly all round (sewists know this). Uneven plaids need a "one direction only" layout.

**LAY-06: Motif placement and fussy cutting (live view)**
- *What it does:* Lets me see the fabric through the projected piece outline (on the table directly, or via a camera image on the laptop), and slide the piece to centre a motif, avoid bullseye placement, or frame a quilt block motif.
- *Who benefits:* Quilters (fussy cutting); garment sewists with large prints; cosplayers; bag makers (placing a motif on a bag front).
- *Why it matters:* Motif placement is visual; you need to see the fabric and the piece together.
- *Priority:* High value
- *Notes:* On the table, the fabric *is* the live view, which is a natural strength of projection. On the laptop, a camera overlay helps planning before going to the table.

**LAY-07: Border print and engineered prints**
- *What it does:* Lets me align a piece edge (typically the hem) to a fabric feature (a border along the selvage) and rotates the layout accordingly (crosswise grain).
- *Who benefits:* Int/Adv; saree/border-print sewists; costumers.
- *Why it matters:* Border prints require cross-grain layouts that standard layouts do not anticipate.
- *Priority:* Nice-to-have

**LAY-08: Multi-material layouts**
- *What it does:* Separate layouts for shell, lining, interfacing, contrast and pocketing, each with its own fabric profile and piece subset, switchable in one tap.
- *Who benefits:* All users making lined/structured garments; tailors; bag makers (bags have 4–6 materials).
- *Why it matters:* "I'm cutting interfacing now, show me only interfacing pieces, laid out on my 90 cm interfacing."
- *Priority:* Must-have

**LAY-09: Sectioned layouts for small tables**
- *What it does:* Divides a long layout into table-sized sections with overlap, shows a minimap of where I am, and guides me through "cut section 1 → advance fabric by X cm → register → cut section 2".
- *Who benefits:* Users with limited space; nearly everyone (fabric is always longer than the projection).
- *Why it matters:* This is the main logistical challenge of projector cutting.
- *Priority:* Must-have
- *Notes:* Pieces that straddle a section boundary must be handled: either moved to one section, or projected with a clear "this piece continues" marker. Advance distances must be explicit ("pull the fabric 85 cm towards you"). See POS-05 for registration.

**LAY-10: Layout from pattern's own cutting diagram**
- *What it does:* Recreates the designer's suggested layout for my size and fabric width as a starting point.
- *Who benefits:* Beg.
- *Why it matters:* Beginners trust the designer's layout and are scared to improvise.
- *Priority:* Nice-to-have
- *Notes:* Usually needs manual setup; it's a convenience, not a correctness feature.

**LAY-11: Multi-ply and multi-size production markers**
- *What it does:* Builds markers for multiple sizes and quantities at once (e.g., 2×S, 3×M, 2×L), for cutting through a stack of plies, with efficiency reporting and export to standard marker formats.
- *Who benefits:* Pro; small-batch makers; costume shops (chorus costumes).
- *Why it matters:* Small-batch production is where projector cutting can compete with paper markers or plotters.
- *Priority:* Nice-to-have (High value for Pro)
- *Notes:* Shade-sorting: pieces for one garment must be close together in the marker if the fabric shades along its length.

**LAY-12: Bias and quilting geometry helpers**
- *What it does:* Helpers for bias cutting (45° lines, continuous bias tube calculations), quilting units (HSTs, QSTs, flying geese, strips and sub-cuts), and repeats.
- *Who benefits:* Quilters; bias-cut dressmakers; bag makers (binding).
- *Why it matters:* Quilters cut hundreds of identical shapes; efficient arrays save hours.
- *Priority:* Nice-to-have (High value for quilters)

**LAY-13: Layout validation before cutting**
- *What it does:* A pre-flight check: all pieces placed with correct quantities, no overlaps, all within the fabric and away from flaws, nap consistent, grainlines within tolerance, matching satisfied, every material accounted for.
- *Who benefits:* All users.
- *Why it matters:* Catches the "two left sleeves" and "forgot the pocket bag" mistakes before the blade touches the fabric.
- *Priority:* Must-have
- *Notes:* Present as a checklist with green/amber/red, not as a blocking modal. Let me knowingly accept warnings ("yes, I'm cutting the pocket bags from scrap later").

---

## B9. Projecting and positioning on fabric

**POS-01: Live piece adjustment at the table**
- *What it does:* Lets me nudge, rotate (with grain lock), and flip a piece while standing at the table, without walking back to the laptop, via remote, touch or large controls.
- *Who benefits:* All users.
- *Why it matters:* At the table I see the flaw, the motif, or the selvage edge, and need to shift a piece by 1 cm.
- *Priority:* Must-have
- *Notes:* Nudge steps of 1 mm, 5 mm, 1 cm, configurable. Rotation must respect grain/nap rules (warn on violation).

**POS-02: Grain-to-selvage alignment aid**
- *What it does:* Projects the distance from each end of the grainline to a reference edge (the selvage or fold I identify), so I can align grain without a ruler; or snaps the grainline parallel to a line I indicate on the fabric.
- *Who benefits:* All users.
- *Why it matters:* The classic grain check (measure from both ends of the grainline to the selvage) requires two measurements with a ruler for every piece.
- *Priority:* High value
- *Notes:* I indicate the selvage by tapping two points on it (pointer, touch, camera). The software shows the grainline's offset at each end and auto-aligns on request.

**POS-03: Fabric edge registration**
- *What it does:* I mark the fabric's actual edge (selvage, fold or straightened cut edge) at the table, and the layout snaps to it, accounting for the fabric not lying perfectly square to the table.
- *Who benefits:* All users.
- *Why it matters:* The fabric is never perfectly square on the table; the layout must follow the fabric, not the table.
- *Priority:* Must-have
- *Notes:* Indicate the edge by pointer, camera or tapping. Pieces must stay rigid: never warp a layout to follow a curved fold or wavy selvage. The edge is a guide, and a big mismatch (a bowed fold, a selvage that wanders) should be flagged so I can fix the fabric, not the pattern.

**POS-04: Measure on the table**
- *What it does:* A projected measuring tool: tap two points on the table and see the distance; trace an edge to get its length; measure the fabric's usable width.
- *Who benefits:* All users.
- *Why it matters:* I want to know whether this remnant is 62 cm wide without going for a tape measure.
- *Priority:* Nice-to-have

**POS-05: Re-registration after moving fabric**
- *What it does:* After I advance the fabric, I identify 2+ reference points that moved with the fabric (cut edges, chalk marks, pins, or printed stickers/markers placed on the fabric) and the software re-aligns the layout to them.
- *Who benefits:* All users with layouts longer than their table (nearly everyone).
- *Why it matters:* Re-registration is the main frustration with projector cutting. Guessing leads to wasted fabric, or worse, overlapping cuts.
- *Priority:* Must-have
- *Notes:* Simplest version: project the expected positions of the previous section's cut edges and let me slide the layout until they match the real cut edges, with fine nudge controls. Better: removable sticker targets, detected by camera. Show a residual error after registration ("aligned within ~1 mm").

**POS-06: Camera-based fabric tracking**
- *What it does:* A camera continuously tracks the fabric position (via its edges, its weave/print texture, or markers) and keeps the projected layout locked to the fabric even when the fabric moves.
- *Who benefits:* All users; huge for small tables and slippery fabrics.
- *Why it matters:* The fabric shifts when I lean on it or slide it. The projection stays put and becomes wrong.
- *Priority:* Moonshot
- *Notes:* Must never update during the cut itself without my knowledge; a moving line under a blade is dangerous. Default: alert on shift, re-lock on request.

**POS-07: "Where's my piece?" overview**
- *What it does:* A minimap (on the projection margin or a companion device) showing the full layout, which section I'm in, and which pieces are cut.
- *Who benefits:* All users.
- *Why it matters:* Mid-session I lose track of how much fabric is left and where I am.
- *Priority:* High value

**POS-08: Lock mode**
- *What it does:* Locks the layout and view so that accidental input (bumping the touchscreen, a stray click, a pet on the keyboard) cannot move anything during cutting.
- *Who benefits:* All users.
- *Why it matters:* An accidental drag mid-cut moves the line under my blade.
- *Priority:* Must-have
- *Notes:* Clear on-projection indicator of lock state (a small padlock in the margin). Unlocking takes a deliberate action.

---

## B10. Hands-free and at-the-table controls

**CTRL-01: Remote and keyboard shortcuts for core actions**
- *What it does:* All at-the-table actions (next/previous piece, mark piece cut, nudge, toggle lines, test square, lock/unlock, advance section) available on a handheld remote, a presenter clicker, a numeric keypad or a game controller.
- *Who benefits:* All users.
- *Why it matters:* "My hands are holding a rotary cutter, I can't walk to the laptop." A €20 presenter clicker can save 50 round trips per session.
- *Priority:* Must-have
- *Notes:* Must work with common presenter remotes (which send page up/down, arrows, B/period, F5/Esc). Let me remap. Give audible/visible feedback for each press.

**CTRL-02: Foot pedal support**
- *What it does:* Maps USB/Bluetooth foot pedals to actions (next piece, mark cut, toggle display).
- *Who benefits:* All users who cut with both hands; users with limited hand mobility.
- *Why it matters:* Both hands are on the fabric: one smoothing, one cutting.
- *Priority:* High value

**CTRL-03: Voice commands**
- *What it does:* Short, robust voice commands ("next piece", "mark cut", "show test square", "nudge left 5", "flip", "lock", "lines white").
- *Who benefits:* All users; users with limited mobility; low vision.
- *Why it matters:* Fully hands-free, no device to find.
- *Priority:* High value
- *Notes:* Must work offline and in a noisy room (steam iron, music). Confirm destructive or layout-changing commands with a spoken/visual confirmation. A push-to-talk option (foot pedal) avoids accidental triggers.

**CTRL-04: Phone/tablet as a companion controller**
- *What it does:* A phone or tablet acts as a large-button remote and a second screen: piece list, cut checklist, instructions, nudge controls, and minimap.
- *Who benefits:* All users.
- *Why it matters:* The phone is in my apron pocket anyway; the laptop is across the room.
- *Priority:* High value
- *Notes:* Big targets (fingers are dusty, gloves on for leather). Must not require internet (local network connection).

**CTRL-05: Projected on-table buttons**
- *What it does:* Projects large buttons in the table margin that I can "press" with my hand or a tool (detected by camera or depth sensor).
- *Who benefits:* All users; makes the table itself the interface.
- *Why it matters:* No device to hold at all.
- *Priority:* Moonshot
- *Notes:* Must avoid false triggers (fabric movement, my arm passing over). Use dwell time.

**CTRL-06: Readable-from-a-distance status bar**
- *What it does:* A projected status strip in the table margin: current piece, material, section, calibration status, lock state, number of pieces left.
- *Who benefits:* All users.
- *Why it matters:* I need to know what mode I'm in without walking to the laptop.
- *Priority:* High value
- *Notes:* Must avoid the cutting area. Large text (at least ~2.5 cm cap height at typical table distance).

---

## B11. Marking

**MARK-01: Marking mode**
- *What it does:* After a piece is cut, switches the projection to show only markings (notches, dots, darts, pleats, placements, fold lines, buttonholes), high-contrast and enlarged where appropriate, with the outline kept as a faint reference.
- *Who benefits:* All users.
- *Why it matters:* Marks get missed when they compete with the cut line and labels.
- *Priority:* Must-have

**MARK-02: Flip for wrong-side marking**
- *What it does:* When I flip a cut piece over (to mark on the wrong side), I tell the software, and it mirrors the markings to match the flipped piece, letting me re-align by the cut outline.
- *Who benefits:* All users.
- *Why it matters:* Marks go on the wrong side, but the right side is often up during cutting (for motif placement, or because of single-layer cutting).
- *Priority:* High value
- *Notes:* Snap/re-register to the piece outline quickly (drag to fit, or camera fit).

**MARK-03: Marking checklist per piece**
- *What it does:* Lists every mark on the current piece and lets me tick them off; can highlight each mark in turn.
- *Who benefits:* Beg (they don't know which marks matter); Adv (complex tailoring with 20+ marks per piece).
- *Why it matters:* Missing one dot means a pocket in the wrong place.
- *Priority:* Nice-to-have

**MARK-04: Marking method guidance**
- *What it does:* Suggests appropriate marking methods for the fabric and the mark type (snip notch vs. outward triangle; tailor's tack for velvet; chalk on wool; heat-erase pen — test first — on cotton; thread tracing for couture; awl hole for leather).
- *Who benefits:* Beg/Int.
- *Why it matters:* Beginners use a pen on silk and ruin the right side.
- *Priority:* Nice-to-have
- *Notes:* Keep it short and skippable. Never nag experts.

**MARK-05: Notch style choices**
- *What it does:* Lets me choose how notches are shown and cut: as short snip lines into the allowance, as outward triangles, as single/double/triple notches per the pattern's convention.
- *Who benefits:* All users; especially on fabrics that fray (outward triangles) or narrow allowances.
- *Why it matters:* A 1 cm snip into a 6 mm knit allowance cuts the garment.
- *Priority:* Nice-to-have
- *Notes:* Snip depth should never exceed half the allowance; warn if it does.

**MARK-06: Placement lines for right-side marks**
- *What it does:* Projects placement lines (pockets, buttonholes, appliqué, trim) onto the right side precisely when needed, so I can place without marking at all (pin or baste in place directly under the projection).
- *Who benefits:* Int/Adv; costumers (trim placement); bag makers (hardware placement).
- *Why it matters:* The projection can *replace* marking for some tasks. I can place the patch pocket under the light and pin it.
- *Priority:* High value
- *Notes:* This is one of the unique strengths of projection: placing, not just cutting.

---

## B12. Labeling, tracking and organization

**TRK-01: Cut tracking**
- *What it does:* Marks pieces as cut (per material, per copy), shows them as done in the projection (outlined ghost or hatched), and tracks progress against the cutting list.
- *Who benefits:* All users.
- *Why it matters:* "Did I cut the second collar?" Over a multi-day session I lose track.
- *Priority:* Must-have
- *Notes:* One-press "mark cut" on remote/pedal. Undoable. Visible ghost so I don't cut the same place twice.

**TRK-02: Printable labels and tags**
- *What it does:* Prints labels (or a sheet of sticky labels) with piece name, size, material, quantity, right-side indicator and project name; optionally a QR code linking back to the piece in the project.
- *Who benefits:* All users; Pro bundles; costume shops (actor name per piece).
- *Why it matters:* Pieces get mixed up. Bundles need tickets.
- *Priority:* Nice-to-have (High value for Pro/costume)

**TRK-03: Projected label text for chalk/pen**
- *What it does:* Projects short label text (e.g., "BACK L 2/2 ↑") in the seam allowance or a chosen spot of the piece, sized for writing over with chalk or pen, or for placing a sticky label.
- *Who benefits:* All users.
- *Why it matters:* Labelling is fastest when I just trace what's projected.
- *Priority:* Nice-to-have

**TRK-04: Bundling and sewing order**
- *What it does:* Groups cut pieces into bundles by construction step or by garment unit, generating a checklist for sewing ("Bundle 1 – Bodice: front ×1, back ×2, front facing ×1, back facing ×2, interfacing ×3").
- *Who benefits:* Int/Adv; Pro production; costume shops.
- *Why it matters:* The handoff to sewing is where cut pieces get lost.
- *Priority:* Nice-to-have

**TRK-05: Session summary**
- *What it does:* At the end of a cutting session, shows a summary: what's cut, what's left, notes, materials remaining.
- *Who benefits:* All users.
- *Why it matters:* "Where was I?" on Wednesday.
- *Priority:* Nice-to-have

---

## B13. Handoff to sewing and after the project

**AFT-01: Notes attached to pieces and projects**
- *What it does:* Lets me attach notes and photos to the project, a piece, or a seam ("next time, take 1 cm off the shoulder").
- *Who benefits:* All users.
- *Why it matters:* Notes on a paper pattern used to persist with the pattern; notes in a PDF world get lost.
- *Priority:* High value

**AFT-02: Saved layouts per fabric width**
- *What it does:* Saves layouts as reusable templates keyed by fabric width and fabric type, so the next time I cut the same pattern in the same width I start from my previous layout.
- *Who benefits:* Int/Adv; Pro; people who make "TNT" (tried-and-true) patterns repeatedly.
- *Why it matters:* My TNT T-shirt gets made 10 times a year on the same width of jersey.
- *Priority:* High value

**AFT-03: Single-piece re-cut**
- *What it does:* Quickly project one piece (from any project version) for a re-cut, on remnants, without rebuilding the full layout.
- *Who benefits:* All users.
- *Why it matters:* I botched a sleeve or a facing. I need it fast from leftovers.
- *Priority:* High value

**AFT-04: Block-fuse re-cut**
- *What it does:* Projects a piece outline over a block-fused rectangle so I can re-cut accurately after fusing shrinkage.
- *Who benefits:* Adv tailors; Pro.
- *Why it matters:* Fusing shrinks fabric; re-cutting is standard tailoring practice for precision.
- *Priority:* Nice-to-have

**AFT-05: Export**
- *What it does:* Exports altered patterns (PDF at true scale, tiled PDF, DXF-AAMA, SVG with units) and layouts (marker files, PDF layout diagrams, an image for sharing).
- *Who benefits:* All users; Pro (sending to plotters or cutting services); teachers; designers.
- *Why it matters:* My work must not be locked into one tool. I may need to print a piece on paper for a quick check.
- *Priority:* High value
- *Notes:* Respect the pattern designer's licence: exports for personal use, no stripping of copyright notices. (See Section D.)

**AFT-06: Instruction viewer linked to pieces**
- *What it does:* Shows the instruction steps with piece references highlighted, on the companion device, during sewing.
- *Who benefits:* Beg/Int.
- *Why it matters:* "Which piece is #7 again?" at the sewing machine.
- *Priority:* Nice-to-have

---

## B14. Accessibility

**ACC-01: Colour-blind-safe palettes and non-colour cues**
- *What it does:* Ensures every meaningful distinction (size lines, cut vs. seam line, materials, cut/uncut status) is also shown by dash pattern, thickness, symbol or label, not colour alone; offers palettes tested for the common colour-vision deficiencies.
- *Who benefits:* Colour-blind users (~8% of men); also everyone on coloured fabrics, where projected colours shift.
- *Why it matters:* Red/green size lines are indistinguishable for many users, and projected colour on coloured fabric shifts unpredictably for everyone.
- *Priority:* Must-have

**ACC-02: Low-vision support**
- *What it does:* Thick-line mode, very large text and labels, high-contrast themes, magnifier on the companion device, and audio feedback for actions.
- *Who benefits:* Low-vision users; older sewists (a big part of the community); everyone in poor lighting.
- *Why it matters:* Fine lines and small text are the default in pattern design; many sewists cannot read them on fabric.
- *Priority:* High value
- *Notes:* Thick lines must be drawn *centred* on the true line, and the true line's position should be shown (e.g., a thin dark core inside a thick bright band), so accuracy isn't lost.

**ACC-03: Seated/limited-reach working modes**
- *What it does:* Lets me define a reachable working zone (e.g., the 60 cm nearest the table edge) and organizes the layout/sections and on-table controls within it.
- *Who benefits:* Wheelchair users; users with limited mobility or reach; floor cutters; kids.
- *Why it matters:* Reaching across a 90 cm table to cut is impossible or painful for many.
- *Priority:* Nice-to-have

**ACC-04: Screen reader and keyboard accessibility for the desktop UI**
- *What it does:* Full keyboard navigation and screen reader labels for all non-visual parts of the app (project management, piece lists, settings).
- *Who benefits:* Blind and low-vision users (who may cut with assistance); keyboard-only users.
- *Why it matters:* Basic accessibility is a must in any modern tool.
- *Priority:* High value

**ACC-05: Fatigue-aware design**
- *What it does:* Minimizes walking, reaching, and fine motor actions; avoids rapid flashing or animations by default; supports short sessions with robust resume.
- *Who benefits:* Users with chronic pain, fatigue, or arthritis; older users.
- *Why it matters:* Cutting a full garment takes 1–3 hours standing. Each round trip to the laptop costs energy.
- *Priority:* Nice-to-have

---

## B15. Guidance, learning and guardrails

**LRN-01: Beginner guided mode**
- *What it does:* A step-by-step guided path through the workflow (choose size → prepare fabric → calibrate → verify → lay out → cut → mark → label), with short explanations and pictures at each step, skippable by experts.
- *Who benefits:* Beg; teachers.
- *Why it matters:* Beginners don't know the order of operations, and the software's power becomes a hazard.
- *Priority:* High value

**LRN-02: Contextual warnings for classic mistakes**
- *What it does:* Warns about classic errors at the point of action: piece not mirrored on single layer; fold piece placed away from the fold; grainline off by >2°; nap reversed; seam line selected instead of cut line; calibration not verified this session; directional print not set.
- *Who benefits:* All users; fatigued experts.
- *Why it matters:* These are the mistakes that waste fabric.
- *Priority:* Must-have
- *Notes:* Warnings must be specific, explain *why*, and be dismissible with "don't warn again for this piece". Too many generic warnings get ignored.

**LRN-03: Glossary and visual explanations**
- *What it does:* Tap any term (nap, selvage, grainline, ease, notch) for a short explanation with an image.
- *Who benefits:* Beg; non-native speakers; international users with different terminology.
- *Why it matters:* Terminology is a barrier ("bias", "on the fold", "selvage" vs "selvedge").
- *Priority:* Nice-to-have

**LRN-04: Teaching / demo mode**
- *What it does:* For instructors: highlight and annotate parts of the projection, step through a demo, and save a lesson layout.
- *Who benefits:* Teachers; sewing schools; YouTube creators.
- *Why it matters:* Projection is a great classroom tool for demonstrating layouts and marking.
- *Priority:* Nice-to-have

**LRN-05: Units and conventions**
- *What it does:* Supports metric and imperial (with fractions: 5/8 in., 3/8 in.) everywhere, with consistent display and input, and regional terminology.
- *Who benefits:* All users; international patterns.
- *Why it matters:* US patterns use 5/8 in. allowances; EU uses 1–1.5 cm; quilters think in 1/4 in.
- *Priority:* Must-have
- *Notes:* Input should accept "5/8", "1 1/4", "1.5cm", "15mm". Store precisely, display in the user's preferred unit.

---

## B16. Niche-specific features

**NICHE-01: Leather mode**
- *What it does:* Hide outline capture, quality zones, flaw avoidance, stretch direction (backbone) arrows, no-pin marking (awl holes, silver pen), and stitching hole and edge-line projection for hand-stitching.
- *Who benefits:* Leatherworkers; bag makers; cosplayers.
- *Why it matters:* Leather is expensive and irregular; layout matters more than with any woven.
- *Priority:* High value (for leather)
- *Notes:* Stitching hole positions (pricking iron spacing, e.g., 3.85 mm or 4 mm) projected along the stitch line, matched across pieces to be joined.

**NICHE-02: Quilting mode**
- *What it does:* Block and unit library, fussy-cut windows, strip-and-sub-cut planning, rotary-cut sequences, yardage for whole quilts, and repeat-aware fussy cutting (cut 8 identical motif squares).
- *Who benefits:* Quilters.
- *Why it matters:* Quilters cut many identical units; fussy cutting identical motifs is slow with templates.
- *Priority:* Nice-to-have (High value for quilters)
- *Notes:* Quilters use 1/4 in. seams almost universally; default accordingly in quilting mode.

**NICHE-03: Cosplay and foam mode**
- *What it does:* Supports EVA foam, worbla and similar: bevel-edge indication (cut angle for seams), material thickness compensation (CAL-07), and mirrored left/right armour parts.
- *Who benefits:* Cosplayers; theatre props.
- *Why it matters:* Foam patterns need cut angle info and are almost always mirrored pairs.
- *Priority:* Nice-to-have

**NICHE-04: Costume shop workflow**
- *What it does:* Multiple performers' measurements, pieces labelled with performer name, period pattern libraries, and fast single-piece re-cuts for alterations.
- *Who benefits:* Theatrical costume shops; historical costumers.
- *Why it matters:* A shop cuts 20 different versions of one bodice.
- *Priority:* Nice-to-have

**NICHE-05: Tailoring canvases and interlinings**
- *What it does:* Derives chest pieces, hair canvas, and interlining pieces from the shell with standard tailoring offsets (canvas cut without allowances, chest piece shapes, bias-cut tapes along the roll line), and projects the roll line, break point and padding stitch zones.
- *Who benefits:* Tailors; advanced sewists making jackets/coats.
- *Why it matters:* Tailoring has a dozen internal pieces derived from the shell; drafting them is tedious.
- *Priority:* Nice-to-have

**NICHE-06: Zero-waste and pattern-cutting play**
- *What it does:* Supports zero-waste design: fill the fabric rectangle, see leftover areas highlighted, and convert leftover shapes into pieces (pockets, facings, ties).
- *Who benefits:* Zero-waste sewists; designers; sustainability-focused users.
- *Why it matters:* Leftover visualization helps reduce waste.
- *Priority:* Nice-to-have

---

## B17. Data, trust and reliability

**TRUST-01: Always-visible scale and calibration status**
- *What it does:* Shows a small but always-visible indicator: calibration profile, last verified time, any scale factors in effect (shrinkage, file corrections), and lock state.
- *Who benefits:* All users.
- *Why it matters:* If I don't know the current state, I can't trust it.
- *Priority:* Must-have

**TRUST-02: Offline-first, local storage**
- *What it does:* Works fully offline; stores projects locally (with optional sync/backup).
- *Who benefits:* All users; workshops with bad Wi-Fi; privacy-conscious users.
- *Why it matters:* A cloud outage must never stop me from cutting. Body measurements are personal data.
- *Priority:* Must-have

**TRUST-03: Robust performance**
- *What it does:* Smooth, flicker-free projection at the projector's native resolution, with no lag when nudging, and no crashes mid-session (with autosave and crash recovery to the exact state).
- *Who benefits:* All users.
- *Why it matters:* A crash or a frozen projection mid-cut is dangerous with a rotary blade in hand, and losing an hour's layout work is infuriating.
- *Priority:* Must-have

**TRUST-04: Pattern copyright respect**
- *What it does:* Preserves designer info and copyright notices, does not facilitate redistribution, and keeps exports as personal copies.
- *Who benefits:* Designers (whose goodwill the ecosystem depends on); users (legal clarity).
- *Why it matters:* Indie designers will recommend (or warn against) the tool.
- *Priority:* High value

---

**Feature count:** 121 features across 17 groups (PRJ 5, SIZE 5, IMP 11, EDIT 11, FAB 5, CAL 10, DISP 10, LAY 13, POS 8, CTRL 6, MARK 6, TRK 5, AFT 6, ACC 5, LRN 5, NICHE 6, TRUST 4).

---

# C. Top 15

These are ranked by how much they improve real outcomes: fewer ruined cuts, better accuracy, less fabric used and less time spent. Accuracy and trust come first, because nothing else matters if a 1% error gets into the cut.

1. **Multi-point warp calibration with residual error report (CAL-02).** Every other feature rests on true scale *everywhere on the table*, not just in the centre. Four-corner keystone correction leaves millimetres of error at the edges, and that is exactly where long pieces such as skirt panels and trouser legs sit. Reporting the residual error per point turns "I hope it's right" into "I know it's within 0.8 mm".

2. **Verification overlay: movable test square, long ruler and diagonals (CAL-04).** Trust comes from checking with my own ruler. A test square I can summon anywhere, at any time, with one button is the sewist's equivalent of measuring the printed test square, and it catches drift, bumps and display changes before they become ruined fabric.

3. **Single-size isolation and highlight (SIZE-01).** Cutting on the wrong size line is the most common error I see in classes, and it is completely preventable. Hiding every size except mine (or my blend) eliminates it.

4. **Cut quantity and mirroring logic (LAY-02).** "Two left sleeves" and "half a back cut on a single layer" are the classic fabric-wasters, and they happen to experts when they are tired. Automatic, clearly labelled mirror copies and fold handling prevent them.

5. **Calibration drift detection with quick re-registration (CAL-05).** Bumps happen in every session: a hip against the table, a cat, a sagging boom arm. Making drift visible at a glance (crosshairs on fixed reference marks), and easy to fix without a full recalibration, prevents silent, systematic mis-cuts.

6. **Dark-field display with adjustable line colour, width and halo (DISP-01, DISP-02, DISP-03 together).** If I cannot see the line, I cannot cut on it. Navy wool, black velvet, busy florals and white-on-white all need different treatment. Bright lines on a dark field, with a halo for busy prints, solve 90% of visibility complaints.

7. **Remote/clicker control of all at-the-table actions (CTRL-01).** Hands are busy, and the laptop is across the room. A cheap presenter remote that handles next piece, mark cut, nudge, test square and lock removes dozens of round trips per session. It also improves accuracy, because I stop cutting "approximately" just to avoid walking to the laptop.

8. **Sectioned layouts and re-registration after moving fabric (LAY-09 + POS-05).** Fabric is always longer than the projection. Without a guided "advance X cm, then register against the previous cut edges" workflow, every section boundary is a source of overlap, gaps and waste. This is the main logistical pain of projector cutting.

9. **Seam allowance manager with correct corners and hem shaping (EDIT-01).** Many patterns have no allowances, and many sewists want different allowances per edge. Naive offsets produce wrong hem and dart shapes that experienced sewists spot instantly, and they cause real construction problems. Done correctly, this replaces hours of hand-tracing.

10. **Virtual fabric layout with nap and grain enforcement (LAY-01 + LAY-03).** Layout on the real fabric width, with overlaps flagged, grain locked and nap enforced, is where fabric savings and correctness both come from. An upside-down piece on velvet is unrecoverable.

11. **Layout validation pre-flight (LAY-13).** One checklist before the first cut catches missing pieces, wrong quantities, overlaps, flaw collisions, nap errors and unassigned materials. It costs seconds and saves metres.

12. **Cut tracking with ghosted done pieces (TRK-01).** "Did I cut the second collar?" Over multi-session, multi-material projects, a clear record of what's cut (and a visible ghost so I never cut the same spot twice) prevents both missing and duplicate pieces.

13. **Multi-material layouts: shell, lining, interfacing, pocketing (LAY-08 + PRJ-04).** Secondary materials are where pieces get forgotten. Treating each material as its own layout with its own width and piece list makes cutting a lined jacket a checklist instead of a memory test.

14. **Large, legible on-fabric labels and grainline emphasis (DISP-05 + DISP-06).** Knowing which piece I'm cutting, how many, in which material, and where the grain runs, all readable from standing height, prevents mix-ups. A full-length grainline makes grain alignment fast and accurate.

15. **Scale check on import (IMP-05) together with display output integrity checks (CAL-10).** Scale errors stack: file × import × display × calibration. Catching a mis-scaled file or a changed OS display scale *before* cutting prevents the most insidious error of all, which is a consistent few-percent error that looks right until the garment does not fit.

**Honourable mentions** (just outside the top 15): auto-nesting (LAY-04), plaid matching (LAY-05), grain-to-selvage alignment aid (POS-02), photo digitizing with accuracy report (IMP-06), foot pedal and voice (CTRL-02, CTRL-03), lock mode (POS-08), and seam walking (EDIT-06).

---

# D. Anti-features and Pitfalls

These are things the software must **never** do, along with design mistakes that would make experienced sewists stop trusting it.

### Scale and accuracy

1. **Never rescale silently.** No "fit to screen", no "fit to table", no automatic correction of a file's scale without showing the factor and getting my explicit confirmation. Any non-1.0 scale factor in effect (shrinkage compensation, a file correction) must be visible on the projection at all times.
2. **Never present an unverified calibration as trustworthy.** If calibration has not been verified this session, or the display configuration has changed since calibration, say so prominently.
3. **Never claim accuracy you don't have.** Show measured residual error. "Calibrated" without numbers means nothing to an experienced user. If camera-based calibration is estimated at ±2 mm, say ±2 mm.
4. **Never be accurate only in the centre.** Accuracy at the edges of the projection is where it matters most for long pieces. A good centre with a poor corner is worse than uniformly mediocre, because it builds false confidence.
5. **Never let a display setting change silently invalidate calibration.** A new monitor plugged in, an OS scale change, the projector's own auto-keystone or eco mode: detect, warn and block cutting mode until it is re-verified.
6. **Never treat proportional scaling as grading.** Scaling a size 12 by 110% is not a size 16. If a quick scale tool exists, it must be clearly labelled and never called "grading" or "resizing to your size".

### Pattern integrity

7. **Never hide the grainline in cutting mode.** Not for clean looks, not for decluttering. Grain is non-negotiable.
8. **Never modify the original pattern destructively.** The purchased file must always be recoverable, unchanged.
9. **Never alter lines without moving notches and markings.** An alteration that moves the seam but leaves the notch behind produces a garment that doesn't go together.
10. **Never apply a naive offset for hems, darts and corners.** Experienced sewists will see wrong hem allowance shapes immediately and conclude the software doesn't understand sewing.
11. **Never auto-alter one piece without telling me what happened to related pieces.** Either propagate with my confirmation or flag clearly that the facing/lining/sleeve now doesn't match.
12. **Never drop or forget dimension-only pieces.** If the pattern says "cut 2 ties 5 × 80 cm", they must appear in the cutting list.

### Layout

13. **Never violate grain, nap or fold constraints to save fabric** without an explicit, per-piece override by me. An auto-nest that rotates a sleeve 90° to save 10 cm is worse than no auto-nest.
14. **Never place pieces with zero gap.** Blades need room. Let me set the gap; default to a few millimetres.
15. **Never warp pieces to fit the fabric.** Pieces are rigid shapes. Follow the fabric edge as a reference, but flag mismatches; never bend the pattern.

### Interaction at the table

16. **Never move the projection while I'm cutting** without my action. No auto-reflow, no animated transitions on the cutting layer, no camera-tracking "corrections" while the blade is moving. A moving line under a rotary cutter is a safety issue.
17. **Never require the laptop for routine at-the-table actions.** If I must walk to the laptop to go to the next piece, the design has failed.
18. **Never steal focus or pop up modal dialogs on the projector output.** No update notices, no "rate us" prompts, no OS notifications on the projection. Imagine a notification banner appearing over the piece mid-cut.
19. **Never rely on colour alone** to convey meaning (size, material, status).
20. **Never use flashing or rapid animation by default.** It's distracting and can be harmful for some users.
21. **Never require online access to cut.** No login wall, licence check or cloud dependency at cutting time.

### Workflow and trust

22. **Never automate judgment calls without showing them.** Off-grain print vs. true grain, plaid matching priorities, motif placement, and the sleeve cap ease amount are a sewist's decisions. Suggest, explain, let me decide.
23. **Never bury warnings in noise.** Ten generic warnings per piece train users to click past the one that matters. Warnings must be specific, explained and rare.
24. **Never invent pattern data.** If the grainline isn't known (a digitized piece), ask me; don't guess and hide the guess.
25. **Never upload body measurements or patterns without explicit consent.** Measurements are personal; purchased patterns are licensed.
26. **Never strip designer copyright or attribution**, or make it easy to redistribute purchased patterns.
27. **Never lose work.** Autosave, crash recovery, and exact state restoration are not optional.

---

# E. Open Questions

These are areas where experienced sewists genuinely disagree, or where the right behaviour depends on context. The software should probably offer a choice, with a sensible default.

1. **Cut line vs. seam line as the primary projection.** Most home sewists cut on the cut line (allowances included). Many tailors and couture sewists cut with generous, uneven allowances and *thread-trace the seam line*, so for them the seam line is primary and the cut line is approximate. *Default:* cut line primary; seam line shown distinctly. Offer a "seam line primary" mode.

2. **Dark-field (lines only) vs. lit table (white background, dark lines).** Dark-field gives the best line visibility on most fabrics, but some people find a dark room tiring and want to see the fabric fully lit while cutting. *Default:* dark-field with a faint piece fill; offer a per-fabric preset.

3. **Cutting on the line, inside it, or outside it.** Projected lines have width (often 1–3 mm on fabric). Some sewists split the line; others cut on its outer edge. The software should state where the true line is (the centre of the drawn line) and offer an "outer-edge" rendering option (draw the line entirely outside the true cut edge) for those who cut to the edge of a line.

4. **Fold vs. single layer.** Many advanced sewists cut *everything* single layer for accuracy (especially with plaids, slippery fabric and knits). Others fold for speed and guaranteed mirrored pairs. *Offer both, per fabric*, with the mirroring logic adapting automatically.

5. **Notch style.** Snipped notches (fast, but weaken narrow allowances and fraying fabric) vs. outward triangles (more fabric, safe) vs. chalk marks. It depends on fabric and personal training. *Default:* snips, with warnings on narrow allowances; user choice.

6. **How much automation in alterations.** Some users want "enter your FBA amount and done". Others distrust automation and want paper-like slash-and-spread tools that they control. *Offer both*: guided recipes that show every line they place, and manual tools.

7. **Grain tolerance.** Production allows ±1–2° (sometimes more) to improve marker efficiency. Couture tolerates none. *Default:* exact grain; allow a user-defined tolerance for auto-nesting, clearly displayed.

8. **Nesting multiple sizes or garments in one layout.** Efficient for production; confusing and risky for home sewists. *Hidden by default*, enabled in a production mode.

9. **Plaid matching priority.** Where can matching be sacrificed? Most would match horizontally at side seams and centre front, then the sleeve at the front armhole notch, and accept mismatches at the shoulder and back armhole. Some prioritise the centre back. The software should let me set priorities per project, not hard-code one rule.

10. **Calibration verification frequency.** Some users want to be forced to verify each session; others find this patronising on a fixed ceiling mount. *Default:* a quick one-glance check (crosshairs on reference marks) at each session start, with a full verify only if drift is detected or the configuration changes. Let pros reduce prompts, but keep the visible status.

11. **Camera use.** Cameras enable auto-calibration, drift detection, tracking and fussy-cut previews, but some users find cameras in their home invasive, and they add setup complexity. *Offer camera features as opt-in*, with all core functions working without a camera.

12. **Seam allowance defaults.** 1.5 cm, 1 cm, 5/8 in., 1/4 in. (quilting), 6 mm (knits/overlocker). Regional and craft-specific conventions differ. *Ask once per project*, based on pattern info, region and craft mode.

13. **Fusing shrinkage handling.** Pros block-fuse and re-cut; home sewists usually cut interfacing to the piece and fuse. Should the software compensate for interfacing shrinkage (cut slightly larger)? *Offer as an option* per interfacing type; never by default.

14. **How much hand-holding to show.** Beginners need guidance; experts find it insulting. Skill-level settings are crude (an expert tailor may be a beginner at leather). *Offer per-area guidance levels*, and make every tip dismissible permanently.

15. **Where labels go.** In the seam allowance (hidden after sewing; easy to cut off accidentally), in the middle of the piece (visible on the right side if chalk doesn't fully erase), or on a separate tag. *User choice*, default to a removable tag or wrong-side chalk position.

16. **Right side up or wrong side up while cutting.** Right side up shows the motifs and the print; wrong side up is where marks go. Different sewists (and fabrics) default differently. The software should support both, with mirrored marking (MARK-02).

17. **Auto-advancing to the next piece.** After "mark cut", some want the next piece highlighted automatically; others want to choose. *Default:* suggest the next piece in the cutting order, but don't jump the view without a press.

18. **Units display: decimals vs. fractions.** Imperial users usually want fractions (5/8 in.), but some prefer decimal inches. Metric users split between cm and mm. *User choice*, per measurement type if needed.

19. **Layout ownership: designer's suggested layout vs. my own.** Some designers' layouts are optimized and tested; some are lazy. Beginners trust them; pros ignore them. *Offer both* as starting points.

20. **Sharing layouts and alterations.** Sharing layouts with friends or a class is valuable, but altered patterns are derivative works of copyrighted patterns. The software should allow sharing *layouts and alteration recipes* (which reference the pattern but don't contain it) more freely than the pattern itself. Policy is a business decision, but the default should respect designers.

---

*End of document.*
