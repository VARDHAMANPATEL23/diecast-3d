function buildCar(THREE, H) {
  // Exact 1:64 pixel-calibrated blueprint contract (L=73.0mm, H=20.9mm, WB=43.0mm)
  // Coordinate system: -Z = FRONT, +Z = REAR, +Y = UP, X = 0 center, tires rest at y = 0
  const SPEC = {
    frontZ: -36.5,
    rearZ: 36.5,
    wfZ: -21.5,
    wrZ: 21.5,
    wheelR: 5.4,
    trackFrontX: 12.6,
    trackRearX: 12.9,
    tireWF: 4.0,
    tireWR: 4.5,
    bodyHalfW: 15.1,
    roofY: 20.9,
  };

  // Shared materials (crisp blueprint pearl white body + realistic graphite trim, dark glass, red taillights)
  const panelTex = H.makeColorTexture(1024, (ctx, w, h) => {
    ctx.fillStyle = "#f4f5f7";
    ctx.fillRect(0, 0, w, h);

    // Subtle automotive panel shutlines (matching blueprint linework cleanly)
    ctx.strokeStyle = "rgba(45, 52, 62, 0.34)";
    ctx.lineWidth = 3;

    // Top / Hood / Roof zone (x 20..490, y 20..328; front = bottom y=328, rear = top y=20)
    // Hood V-creases
    ctx.beginPath();
    ctx.moveTo(185, 315);
    ctx.lineTo(155, 215);
    ctx.moveTo(325, 315);
    ctx.lineTo(355, 215);
    ctx.stroke();
    // Hood front seam
    ctx.beginPath();
    ctx.moveTo(105, 300);
    ctx.quadraticCurveTo(255, 318, 405, 300);
    ctx.stroke();
    // Twin roof side channels
    ctx.beginPath();
    ctx.moveTo(148, 200);
    ctx.lineTo(148, 86);
    ctx.moveTo(362, 200);
    ctx.lineTo(362, 86);
    ctx.stroke();
    // Trunk lid seam
    ctx.strokeRect(130, 38, 250, 44);
    // Fuel filler circle on +X rear quarter top/edge
    ctx.beginPath();
    ctx.arc(445, 62, 12, 0, Math.PI * 2);
    ctx.stroke();

    // +X Right Flank (x 532..1004, y 20..328; front = right x=1004, rear = left x=532)
    ctx.beginPath();
    // Door front/rear seams
    ctx.moveTo(820, 120);
    ctx.lineTo(808, 290);
    ctx.moveTo(682, 118);
    ctx.lineTo(662, 286);
    // Lower crisp rocker crease
    ctx.moveTo(845, 265);
    ctx.lineTo(625, 258);
    // Upper character shoulder line
    ctx.moveTo(885, 165);
    ctx.lineTo(595, 152);
    ctx.stroke();
    // Flush GT-R door handle (right)
    ctx.fillStyle = "#2b3038";
    ctx.fillRect(688, 162, 26, 7);

    // -X Left Flank (x 532..1004, y 358..665; front = left x=532, rear = right x=1004)
    ctx.beginPath();
    ctx.moveTo(716, 458);
    ctx.lineTo(728, 628);
    ctx.moveTo(854, 456);
    ctx.lineTo(874, 624);
    ctx.moveTo(690, 603);
    ctx.lineTo(910, 596);
    ctx.moveTo(650, 503);
    ctx.lineTo(940, 490);
    ctx.stroke();
    // Flush GT-R door handle (left)
    ctx.fillStyle = "#2b3038";
    ctx.fillRect(822, 500, 26, 7);

    // Subtle front/rear bumper shutlines
    ctx.strokeStyle = "rgba(45, 52, 62, 0.25)";
    ctx.strokeRect(48, 430, 414, 150);
    ctx.strokeRect(48, 770, 414, 150);
  });

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: panelTex,
    roughness: 0.24,
    metalness: 0.14,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
  });

  const bodyPlainMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f5f7,
    roughness: 0.24,
    metalness: 0.14,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x22262c,
    roughness: 0.56,
    metalness: 0.22,
  });

  const glossBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x16191e,
    roughness: 0.18,
    metalness: 0.25,
    clearcoat: 0.7,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x2a3440,
    roughness: 0.08,
    metalness: 0.18,
    transparent: true,
    opacity: 0.76,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe6eaf0,
    roughness: 0.14,
    metalness: 0.94,
  });

  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x626872,
    roughness: 0.85,
    metalness: 0.04,
  });

  const tailRedMat = new THREE.MeshPhysicalMaterial({
    color: 0xd91a24,
    emissive: 0x4a0509,
    emissiveIntensity: 0.55,
    roughness: 0.16,
    metalness: 0.15,
    clearcoat: 1.0,
  });

  const amberMat = new THREE.MeshStandardMaterial({
    color: 0xf08c24,
    emissive: 0x3b1e02,
    emissiveIntensity: 0.3,
    roughness: 0.2,
  });

  const headLensMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbe5f2,
    emissive: 0x3a4858,
    emissiveIntensity: 0.2,
    roughness: 0.08,
    metalness: 0.35,
    transparent: true,
    opacity: 0.88,
  });

  const makePlateTex = (text) =>
    H.makeColorTexture(256, (ctx, w, h) => {
      ctx.fillStyle = "#14171c";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#e8ecef";
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = "#f2f4f7";
      ctx.font = "700 54px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, w / 2, h / 2 + 2);
    });

  // ------------------------------------------------------------------
  // SUB-WORKER 1: Sculpted Lofted Body Shell (exact side & top curves)
  // ------------------------------------------------------------------
  const body = new THREE.Group();
  const stations = [
    // Nose bumper rounding
    { z: -36.4, halfWidthBottom: 9.8,  halfWidthBelt: 10.6, halfWidthTop: 8.6,  yBottom: 2.3, yBelt: 6.4,  yTop: 8.2,  crown: 0.3 },
    { z: -34.2, halfWidthBottom: 13.0, halfWidthBelt: 13.8, halfWidthTop: 11.4, yBottom: 2.2, yBelt: 8.6,  yTop: 11.0, crown: 0.45 },
    { z: -30.5, halfWidthBottom: 14.3, halfWidthBelt: 14.9, halfWidthTop: 12.6, yBottom: 2.1, yBelt: 10.2, yTop: 12.6, crown: 0.5 },
    // Front wheel arch peak (wide muscular GT-R front fenders)
    { z: -26.0, halfWidthBottom: 14.8, halfWidthBelt: 15.2, halfWidthTop: 13.1, yBottom: 2.0, yBelt: 11.4, yTop: 13.8, crown: 0.55 },
    { z: -21.5, halfWidthBottom: 15.0, halfWidthBelt: 15.3, halfWidthTop: 13.2, yBottom: 2.0, yBelt: 12.0, yTop: 14.4, crown: 0.55 },
    { z: -16.8, halfWidthBottom: 14.6, halfWidthBelt: 15.0, halfWidthTop: 12.9, yBottom: 2.0, yBelt: 12.5, yTop: 14.9, crown: 0.5 },
    // Cowl / A-pillar base
    { z: -12.4, halfWidthBottom: 14.2, halfWidthBelt: 14.7, halfWidthTop: 12.7, yBottom: 2.1, yBelt: 13.0, yTop: 15.3, crown: 0.35 },
    // Windshield raked climb (flattened crown so flush glass never clips through hull)
    { z: -7.2,  halfWidthBottom: 14.1, halfWidthBelt: 14.5, halfWidthTop: 10.6, yBottom: 2.1, yBelt: 13.2, yTop: 17.5, crown: 0.1 },
    { z: -2.2,  halfWidthBottom: 14.1, halfWidthBelt: 14.5, halfWidthTop: 9.8,  yBottom: 2.1, yBelt: 13.3, yTop: 19.9, crown: 0.3 },
    // Roof crest
    { z: 3.0,   halfWidthBottom: 14.1, halfWidthBelt: 14.6, halfWidthTop: 9.6,  yBottom: 2.1, yBelt: 13.5, yTop: 20.4, crown: 0.42 },
    { z: 8.5,   halfWidthBottom: 14.3, halfWidthBelt: 14.8, halfWidthTop: 9.6,  yBottom: 2.1, yBelt: 13.8, yTop: 20.0, crown: 0.35 },
    // Fastback C-pillar sweep (slightly flattened center for flush rear glass)
    { z: 14.5,  halfWidthBottom: 14.7, halfWidthBelt: 15.2, halfWidthTop: 10.2, yBottom: 2.0, yBelt: 14.1, yTop: 18.4, crown: 0.12 },
    // Rear muscular haunches over axle
    { z: 21.5,  halfWidthBottom: 15.1, halfWidthBelt: 15.5, halfWidthTop: 11.6, yBottom: 2.0, yBelt: 14.3, yTop: 16.5, crown: 0.18 },
    // Decklid base & tail shoulder
    { z: 27.5,  halfWidthBottom: 14.6, halfWidthBelt: 15.0, halfWidthTop: 12.2, yBottom: 2.4, yBelt: 13.6, yTop: 15.3, crown: 0.3 },
    { z: 33.4,  halfWidthBottom: 13.6, halfWidthBelt: 14.2, halfWidthTop: 11.6, yBottom: 4.0, yBelt: 12.8, yTop: 14.5, crown: 0.25 },
    { z: 36.2,  halfWidthBottom: 11.0, halfWidthBelt: 12.2, halfWidthTop: 10.2, yBottom: 6.1, yBelt: 11.4, yTop: 13.3, crown: 0.15 },
  ];

  const hullGeom = H.sculptLoft(stations, {
    subdivisions: 64,
    radialSegments: 22,
    creased: true,
    wheelArches: [
      { z: SPEC.wfZ, radius: SPEC.wheelR * 1.06, yCenter: SPEC.wheelR },
      { z: SPEC.wrZ, radius: SPEC.wheelR * 1.06, yCenter: SPEC.wheelR },
    ],
  });
  H.applyBoxUVs(hullGeom);
  const hullMesh = new THREE.Mesh(hullGeom, bodyMat);
  body.add(hullMesh);

  // Subtle hood NACA dual air ducts (flush along sloped hood curve)
  for (const s of [-1, 1]) {
    const ductOuter = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.35, 4.8), glossBlackMat);
    ductOuter.position.set(s * 5.2, 13.85, -23.0);
    ductOuter.rotation.x = -0.14;
    ductOuter.rotation.y = s * -0.06;
    body.add(ductOuter);
  }

  // Sculpted side rocker skirts (low black aero lip between wheel arches)
  for (const s of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.35, 29.0), carbonMat);
    skirt.position.set(s * 14.3, 2.35, 0);
    body.add(skirt);

    // Signature vertical GT-R front fender vent slash behind front wheel
    const ventSlash = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.6, 1.2), glossBlackMat);
    ventSlash.position.set(s * 14.85, 9.8, -14.2);
    ventSlash.rotation.x = 0.36;
    body.add(ventSlash);

    const ventBlade = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 2.0), chromeMat);
    ventBlade.position.set(s * 14.92, 11.4, -14.5);
    ventBlade.rotation.x = 0.36;
    body.add(ventBlade);
  }

  // ------------------------------------------------------------------
  // SUB-WORKER 2: Greenhouse Glass, Black A-Pillars, Seats & Mirrors
  // ------------------------------------------------------------------
  const glass = new THREE.Group();

  // Raked front windshield lying flush along blueprint A-pillar slope (z: -12.3..-2.2, y: 15.1..20.2)
  // +X right-hand rule: +angle tilts top (+Y) toward +Z (rear)
  const wsShape = H.extrudeXY(
    [
      [-11.2, -5.6],
      [11.2, -5.6],
      [9.4, 5.6],
      [-9.4, 5.6],
    ],
    0.35,
    { bevelSize: 0.08 },
  );
  const wsMesh = new THREE.Mesh(wsShape, glassMat);
  wsMesh.position.set(0, 17.95, -7.55);
  wsMesh.rotation.x = Math.atan2(10.0, 5.0);
  glass.add(wsMesh);

  // Blacked-out signature GT-R A-pillars framing windshield edges flush
  for (const s of [-1, 1]) {
    const aPillar = new THREE.Mesh(
      H.tubeCurve(
        [
          [s * 11.4, 15.1, -12.1],
          [s * 10.3, 17.8, -7.1],
          [s * 9.3, 20.1, -2.2],
        ],
        0.58,
        { tubularSegments: 16, radialSegments: 10 },
      ),
      glossBlackMat,
    );
    glass.add(aPillar);

    // Subtle windshield wiper blades resting near cowl
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.22, 0.28), glossBlackMat);
    wiper.position.set(s * 3.6, 15.32, -11.95);
    wiper.rotation.y = s * -0.14;
    glass.add(wiper);
  }

  // Visible front bucket seat headrests inside cabin (seen clearly in Front blueprint!)
  for (const s of [-1, 1]) {
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4.6, 1.4), seatMat);
    seatBack.position.set(s * 4.6, 16.2, -3.5);
    seatBack.rotation.x = -0.22;
    glass.add(seatBack);
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.7, 1.1), seatMat);
    headrest.position.set(s * 4.6, 18.8, -2.8);
    glass.add(headrest);
  }
  const rvMirror = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.65, 0.5), glossBlackMat);
  rvMirror.position.set(0, 19.3, -5.0);
  glass.add(rvMirror);

  // Iconic GT-R side windows mounted proud along tumblehome slope so hull never clips glass
  for (const s of [-1, 1]) {
    const swGroup = new THREE.Group();
    swGroup.position.set(s * 13.15, 16.95, 0);
    swGroup.rotation.z = s * 0.42;
    const localWin = new THREE.Mesh(
      H.extrudeZY(
        [
          [-9.6, -2.05],
          [10.8, -1.65],
          [13.6, -0.75],
          [12.0, 0.85],
          [6.4, 2.35],
          [-1.5, 2.55],
        ],
        0.52,
        { bevelSize: 0.06 },
      ),
      glassMat,
    );
    swGroup.add(localWin);
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 4.1, 1.8), glossBlackMat);
    bPillar.position.set(0, 0.25, 6.2);
    swGroup.add(bPillar);
    const sillBar = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.32, 23.6), glossBlackMat);
    sillBar.position.set(0, -1.65, 2.0);
    sillBar.rotation.x = -0.04;
    swGroup.add(sillBar);
    glass.add(swGroup);
  }

  // Sloped rear fastback backlight with subtle black ceramic surround + defroster lines
  const rwTex = H.makeColorTexture(256, (ctx, w, h) => {
    ctx.fillStyle = "#26303b";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(18, 22, 27, 0.85)";
    ctx.lineWidth = 18;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.strokeStyle = "rgba(180, 195, 210, 0.25)";
    ctx.lineWidth = 2;
    for (let y = 34; y < h - 24; y += 22) {
      ctx.beginPath();
      ctx.moveTo(22, y);
      ctx.lineTo(w - 22, y);
      ctx.stroke();
    }
  });
  const rearGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: rwTex,
    roughness: 0.1,
    metalness: 0.2,
    clearcoat: 1.0,
  });
  const rwGeom = H.extrudeXY(
    [
      [-9.0, -7.2],
      [9.0, -7.2],
      [10.2, 7.2],
      [-10.2, 7.2],
    ],
    0.45,
    { bevelSize: 0.1 },
  );
  // -angle tilts top (+Y) toward -Z (front) so backlight lies cleanly proud on fastback deck
  const rwMesh = new THREE.Mesh(rwGeom, rearGlassMat);
  rwMesh.position.set(0, 18.2, 17.6);
  rwMesh.rotation.x = -Math.atan2(12.2, 4.1);
  glass.add(rwMesh);

  // Sculpted door-mounted wing mirrors (matching top & front blueprint profiles)
  const trim = new THREE.Group();
  for (const s of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.55, 1.0), glossBlackMat);
    stalk.position.set(s * 14.5, 13.5, -8.8);
    stalk.rotation.z = s * 0.28;
    trim.add(stalk);

    const cap = new THREE.Mesh(
      H.beveledExtrude(
        [
          [0, 0],
          [3.1, 0.2],
          [3.2, 1.7],
          [0.3, 1.9],
        ],
        2.1,
        { axis: "y", bevelSize: 0.35 },
      ),
      bodyPlainMat,
    );
    cap.position.set(s * (s > 0 ? 14.8 : 18.0), 14.2, -8.8);
    if (s < 0) cap.position.set(-15.0, 14.2, -8.8);
    // Clean symmetric rounded mirror housing
    trim.remove(cap);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.85, 2.0), bodyPlainMat);
    housing.position.set(s * 16.0, 14.25, -8.6);
    housing.rotation.y = s * -0.18;
    trim.add(housing);
    const mirrorFace = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.35, 0.16), chromeMat);
    mirrorFace.position.set(s * 16.0, 14.25, -7.58);
    mirrorFace.rotation.y = s * -0.18;
    trim.add(mirrorFace);
  }

  // ------------------------------------------------------------------
  // SUB-WORKER 3: Front Fascia (Mouth Grille, Plate, Splitter, Headlights)
  // ------------------------------------------------------------------
  const grilleMeshTex = H.makeColorTexture(256, (ctx, w, h) => {
    ctx.fillStyle = "#181b20";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(85, 92, 102, 0.65)";
    ctx.lineWidth = 3;
    for (let y = 0; y < h; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let x = 0; x < w; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 8, h);
      ctx.moveTo(x + 8, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  });
  const grilleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: grilleMeshTex,
    roughness: 0.6,
    metalness: 0.35,
  });

  // Iconic trapezoidal GT-R front mouth opening
  const frontGrille = new THREE.Mesh(
    H.extrudeXY(
      [
        [-8.6, 2.7],
        [8.6, 2.7],
        [7.4, 8.7],
        [-7.4, 8.7],
      ],
      1.2,
      { bevelSize: 0.15 },
    ),
    grilleMat,
  );
  frontGrille.position.set(0, 0, -35.95);
  trim.add(frontGrille);

  // Horizontal bumper divider bar crossing the mouth + centered NISSAN plate
  const bumperBar = new THREE.Mesh(new THREE.BoxGeometry(15.8, 1.4, 1.3), bodyPlainMat);
  bumperBar.position.set(0, 6.2, -36.15);
  trim.add(bumperBar);

  const plateMat = new THREE.MeshStandardMaterial({ map: makePlateTex("NISSAN"), roughness: 0.38 });
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.0, 0.35), plateMat);
  frontPlate.position.set(0, 6.1, -36.75);
  trim.add(frontPlate);

  // Aggressive lower front chin splitter wrapping nose edge
  const splitter = new THREE.Mesh(
    H.beveledExtrude(
      [
        [-13.8, -36.6],
        [13.8, -36.6],
        [14.9, -31.8],
        [-14.9, -31.8],
      ],
      0.85,
      { axis: "y", bevelSize: 0.18 },
    ),
    carbonMat,
  );
  splitter.position.set(0, 2.15, 0);
  trim.add(splitter);

  // Outer lower bumper brake cooling intakes (left & right corners)
  for (const s of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 0.8), grilleMat);
    intake.position.set(s * 11.4, 4.3, -35.3);
    intake.rotation.y = s * -0.25;
    trim.add(intake);

    // Signature vertical swept R35 headlights seated cleanly proud along nose fender slope
    const hlGroup = new THREE.Group();
    hlGroup.position.set(s * 10.6, 11.75, -32.25);
    hlGroup.rotation.order = "YXZ";
    hlGroup.rotation.y = s * -0.18;
    hlGroup.rotation.x = -0.34;
    const hlHousing = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.65, 6.4), glossBlackMat);
    hlGroup.add(hlHousing);
    const hlLens = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.38, 6.2), headLensMat);
    hlLens.position.set(0, 0.3, 0);
    hlGroup.add(hlLens);
    const hlProjector = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.35, 16), chromeMat);
    hlProjector.rotation.x = Math.PI / 2;
    hlProjector.position.set(0, 0.12, -2.45);
    hlGroup.add(hlProjector);
    const hlAmber = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.36, 1.9), amberMat);
    hlAmber.position.set(s * 1.4, 0.2, -1.5);
    hlGroup.add(hlAmber);
    trim.add(hlGroup);
  }

  // ------------------------------------------------------------------
  // SUB-WORKER 4: Rear Fascia (Quad Taillights, Diffuser, Quad Exhausts, Wing)
  // ------------------------------------------------------------------
  // Iconic 4 circular GT-R afterburner taillights
  for (const s of [-1, 1]) {
    // Outer large ring
    const outerBezel = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.95, 0.55, 24), chromeMat);
    outerBezel.rotation.x = Math.PI / 2;
    outerBezel.position.set(s * 10.4, 11.9, 36.1);
    trim.add(outerBezel);
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.42, 12, 24), tailRedMat);
    outerRing.position.set(s * 10.4, 11.9, 36.42);
    trim.add(outerRing);
    const outerCore = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.35, 18), glossBlackMat);
    outerCore.rotation.x = Math.PI / 2;
    outerCore.position.set(s * 10.4, 11.9, 36.32);
    trim.add(outerCore);

    // Inner slightly smaller ring
    const innerBezel = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.55, 22), chromeMat);
    innerBezel.rotation.x = Math.PI / 2;
    innerBezel.position.set(s * 6.9, 11.9, 36.22);
    trim.add(innerBezel);
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.32, 12, 22), tailRedMat);
    innerRing.position.set(s * 6.9, 11.9, 36.52);
    trim.add(innerRing);
    const innerCore = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.32, 16), glossBlackMat);
    innerCore.rotation.x = Math.PI / 2;
    innerCore.position.set(s * 6.9, 11.9, 36.42);
    trim.add(innerCore);
  }

  // Center Nissan badge + right GT-R badge + rear license plate
  const nissanBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.3, 18), chromeMat);
  nissanBadge.rotation.x = Math.PI / 2;
  nissanBadge.position.set(0, 12.1, 36.35);
  trim.add(nissanBadge);

  const gtrBadge = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.0, 0.25), tailRedMat);
  gtrBadge.position.set(6.2, 9.8, 36.3);
  trim.add(gtrBadge);

  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(6.0, 2.3, 0.3), plateMat);
  rearPlate.position.set(0, 8.2, 36.35);
  trim.add(rearPlate);

  // Rear carbon diffuser tucked cleanly into tail bumper with 5 vertical strakes
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(21.6, 3.2, 2.4), carbonMat);
  diffuser.position.set(0, 4.1, 33.85);
  diffuser.rotation.x = -0.18;
  trim.add(diffuser);
  for (const xFin of [-4.4, -2.2, 0, 2.2, 4.4]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.6, 1.8), glossBlackMat);
    fin.position.set(xFin, 3.65, 34.75);
    fin.rotation.x = -0.2;
    trim.add(fin);
  }

  // Quad chrome/titanium GT-R exhaust barrels (outer & inner left/right)
  for (const exX of [-9.8, -7.5, 7.5, 9.8]) {
    const tip = new THREE.Mesh(
      H.latheAxis(
        [
          [0.88, 0],
          [0.92, 2.5],
          [0.76, 2.6],
          [0.72, 0.4],
        ],
        { axis: "z", sections: 20 },
      ),
      chromeMat,
    );
    tip.position.set(exX, 4.0, 33.2);
    trim.add(tip);

    const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.7, 16), glossBlackMat);
    bore.rotation.x = Math.PI / 2;
    bore.position.set(exX, 4.0, 35.45);
    trim.add(bore);
  }

  // Sculpted body-colored rear GT-R spoiler anchored on twin pedestals on decklid
  const wingBlade = new THREE.Mesh(
    H.extrudeZY(
      [
        [29.8, 16.05],
        [34.8, 17.15],
        [35.2, 17.55],
        [30.2, 16.65],
      ],
      25.6,
      { bevelSize: 0.25 },
    ),
    bodyPlainMat,
  );
  trim.add(wingBlade);
  for (const s of [-1, 1]) {
    // Wing outer winglets / swept tips
    const tipFin = new THREE.Mesh(
      H.extrudeZY(
        [
          [29.4, 15.6],
          [35.3, 16.7],
          [35.5, 17.75],
          [30.1, 16.9],
        ],
        0.75,
        { bevelSize: 0.14 },
      ),
      bodyPlainMat,
    );
    tipFin.position.set(s * 12.6, 0, 0);
    trim.add(tipFin);

    // Sculpted stanchion struts connecting wing cleanly into trunk decklid
    const strut = new THREE.Mesh(
      H.extrudeZY(
        [
          [29.8, 14.2],
          [33.8, 14.2],
          [33.6, 16.8],
          [30.6, 16.4],
        ],
        1.1,
        { bevelSize: 0.14 },
      ),
      bodyPlainMat,
    );
    strut.position.set(s * 8.6, 0, 0);
    trim.add(strut);
  }

  // ------------------------------------------------------------------
  // SUB-WORKER 5: Chassis Floor Pan + 7-Spoke Dark Gunmetal GT-R Wheels
  // ------------------------------------------------------------------
  const chassis = new THREE.Group();
  const floorPan = new THREE.Mesh(new THREE.BoxGeometry(26.0, 1.2, 62.0), carbonMat);
  floorPan.position.set(0, 2.3, -1.2);
  chassis.add(floorPan);

  const wheels = new THREE.Group();
  const wheelCfg = [
    { x: -SPEC.trackFrontX, z: SPEC.wfZ, w: SPEC.tireWF },
    { x: SPEC.trackFrontX, z: SPEC.wfZ, w: SPEC.tireWF },
    { x: -SPEC.trackRearX, z: SPEC.wrZ, w: SPEC.tireWR },
    { x: SPEC.trackRearX, z: SPEC.wrZ, w: SPEC.tireWR },
  ];
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.35, metalness: 0.65 });
  for (const wc of wheelCfg) {
    H.addWheel(wheels, {
      x: wc.x,
      y: SPEC.wheelR,
      z: wc.z,
      radius: SPEC.wheelR,
      width: wc.w,
      spokeCount: 7,
      rimColor: 0x3b4048,
      rimMetalness: 0.85,
      rimRoughness: 0.28,
      rimLipColor: 0x6f7782,
    });
    // Brembo amber brake caliper peeking behind the 7 spokes
    const cal = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.1, 1.5), caliperMat);
    cal.position.set(wc.x * 0.94, SPEC.wheelR + 0.6, wc.z + (wc.z < 0 ? 1.8 : -1.8));
    wheels.add(cal);
  }

  return H.finalizeCar({ body, glass, wheels, chassis, trim });
}
