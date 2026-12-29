function buildCar(THREE, H) {
  // Porsche 911 GT3 RS (2023) — calibrated to blueprint (4572 x 1900 x 1322 mm, WB 2457 mm)
  // 1:64 scale: L = 71.44 mm (z: -35.72..+35.72), W = 29.69 mm, H = 20.66 mm, WB = 38.39 mm
  const SPEC = {
    frontZ: -35.7,
    rearZ: 35.7,
    wfZ: -20.4,
    wrZ: 18.0, // WB = 38.4 mm
    rF: 5.15,
    rR: 5.45,
    wF: 3.9,
    wR: 4.7,
    trackF: 12.6,
    trackR: 13.0,
  };

  // Acid / Lizard Green metallic-gloss body paint matching the uploaded blueprint + shutlines
  const panelTex = H.makeColorTexture(1024, (ctx, w, h) => {
    ctx.fillStyle = "#1fd626";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(12, 32, 16, 0.38)";
    ctx.lineWidth = 3;

    // Top / Frunk / Roof lines (x 20..490, y 20..328)
    ctx.beginPath();
    ctx.moveTo(145, 295);
    ctx.lineTo(135, 200);
    ctx.lineTo(375, 200);
    ctx.lineTo(365, 295);
    ctx.stroke();

    // Side doors (+X x 532..1004, y 20..328; -X x 532..1004, y 358..665)
    ctx.beginPath();
    ctx.moveTo(810, 128);
    ctx.lineTo(800, 292);
    ctx.lineTo(670, 292);
    ctx.lineTo(678, 128);
    ctx.moveTo(718, 466);
    ctx.lineTo(728, 630);
    ctx.lineTo(858, 630);
    ctx.lineTo(850, 466);
    ctx.stroke();

    // Flush door handles & subtle side RS intake accents
    ctx.fillStyle = "#15191d";
    ctx.fillRect(688, 168, 22, 6);
    ctx.fillRect(818, 506, 22, 6);

    // Thin black window surround trim on side beltline
    ctx.fillRect(545, 134, 430, 5);
    ctx.fillRect(545, 472, 430, 5);
  });

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: panelTex,
    roughness: 0.22,
    metalness: 0.16,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
  });

  const bodyPlainMat = new THREE.MeshPhysicalMaterial({
    color: 0x1fd626,
    roughness: 0.22,
    metalness: 0.16,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x24282e,
    roughness: 0.48,
    metalness: 0.26,
  });

  const glossBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x15181c,
    roughness: 0.18,
    metalness: 0.24,
    clearcoat: 0.75,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x29323d,
    roughness: 0.08,
    metalness: 0.18,
    transparent: true,
    opacity: 0.78,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe6ebf0,
    roughness: 0.16,
    metalness: 0.92,
  });

  const tailLightbarMat = new THREE.MeshPhysicalMaterial({
    color: 0xe31c25,
    emissive: 0x6b060a,
    emissiveIntensity: 0.75,
    roughness: 0.14,
    clearcoat: 1.0,
  });

  const headLensMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2eaf2,
    emissive: 0x3b4858,
    emissiveIntensity: 0.25,
    roughness: 0.08,
    metalness: 0.35,
    transparent: true,
    opacity: 0.9,
  });

  // ------------------------------------------------------------------
  // SUB-WORKER 1: Iconic 911 GT3 RS Sculpted Lofted Body Shell
  // ------------------------------------------------------------------
  const body = new THREE.Group();
  const stations = [
    // Low slanted 911 nose cone
    { z: -35.6, halfWidthBottom: 9.2,  halfWidthBelt: 9.8,  halfWidthTop: 7.8,  yBottom: 2.0, yBelt: 5.5,  yTop: 6.8,  crown: 0.25 },
    { z: -33.2, halfWidthBottom: 12.8, halfWidthBelt: 13.4, halfWidthTop: 10.8, yBottom: 1.9, yBelt: 7.4,  yTop: 8.8,  crown: 0.32 },
    { z: -29.2, halfWidthBottom: 14.1, halfWidthBelt: 14.6, halfWidthTop: 12.2, yBottom: 1.9, yBelt: 8.8,  yTop: 10.4, crown: 0.35 },
    // Front wide GT3 RS fenders (raised arches framing frunk valley)
    { z: -24.5, halfWidthBottom: 14.5, halfWidthBelt: 14.9, halfWidthTop: 12.6, yBottom: 1.9, yBelt: 10.2, yTop: 11.7, crown: 0.25 },
    { z: -20.4, halfWidthBottom: 14.7, halfWidthBelt: 15.0, halfWidthTop: 12.6, yBottom: 1.9, yBelt: 10.6, yTop: 12.1, crown: 0.15 },
    { z: -15.6, halfWidthBottom: 14.3, halfWidthBelt: 14.6, halfWidthTop: 12.3, yBottom: 1.9, yBelt: 10.9, yTop: 12.3, crown: 0.12 },
    // Windshield base
    { z: -11.4, halfWidthBottom: 13.9, halfWidthBelt: 14.3, halfWidthTop: 12.0, yBottom: 1.9, yBelt: 11.2, yTop: 12.6, crown: 0.12 },
    // Steep iconic 911 windshield slope
    { z: -5.6,  halfWidthBottom: 13.8, halfWidthBelt: 14.2, halfWidthTop: 10.1, yBottom: 1.9, yBelt: 11.5, yTop: 16.0, crown: 0.1 },
    // Roof peak (exact ~19.1mm canopy crest; rear wing reaches 20.6mm)
    { z: 0.5,   halfWidthBottom: 13.9, halfWidthBelt: 14.3, halfWidthTop: 9.0,  yBottom: 1.9, yBelt: 11.8, yTop: 18.8, crown: 0.42 },
    { z: 6.5,   halfWidthBottom: 14.2, halfWidthBelt: 14.6, halfWidthTop: 9.0,  yBottom: 1.9, yBelt: 12.0, yTop: 18.6, crown: 0.36 },
    // Sweoping 911 fastback rear roof down to engine decklid
    { z: 12.8,  halfWidthBottom: 14.6, halfWidthBelt: 15.0, halfWidthTop: 9.6,  yBottom: 1.9, yBelt: 12.3, yTop: 16.9, crown: 0.14 },
    // Wide muscular rear quarter haunches over axle
    { z: 18.0,  halfWidthBottom: 14.9, halfWidthBelt: 15.3, halfWidthTop: 11.0, yBottom: 1.9, yBelt: 12.6, yTop: 15.1, crown: 0.16 },
    { z: 24.5,  halfWidthBottom: 14.7, halfWidthBelt: 15.1, halfWidthTop: 11.6, yBottom: 2.1, yBelt: 12.3, yTop: 13.9, crown: 0.18 },
    { z: 30.8,  halfWidthBottom: 13.8, halfWidthBelt: 14.4, halfWidthTop: 11.4, yBottom: 3.1, yBelt: 11.6, yTop: 12.9, crown: 0.2 },
    { z: 35.4,  halfWidthBottom: 11.2, halfWidthBelt: 12.4, halfWidthTop: 10.2, yBottom: 4.8, yBelt: 10.4, yTop: 11.9, crown: 0.12 },
  ];

  const hullGeom = H.sculptLoft(stations, {
    subdivisions: 64,
    radialSegments: 22,
    creased: false,
    wheelArches: [
      { z: SPEC.wfZ, radius: SPEC.rF * 1.07, yCenter: SPEC.rF },
      { z: SPEC.wrZ, radius: SPEC.rR * 1.07, yCenter: SPEC.rR },
    ],
  });
  H.applyBoxUVs(hullGeom);
  body.add(new THREE.Mesh(hullGeom, bodyMat));

  // Dual deep twin hood NACA/RS radiator vents flush on front hood
  for (const s of [-1, 1]) {
    const ventBox = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.45, 5.2), carbonMat);
    ventBox.position.set(s * 3.8, 12.25, -21.8);
    ventBox.rotation.x = -0.14;
    ventBox.rotation.y = s * -0.12;
    body.add(ventBox);

    // Top front fender louvered wheel-arch vents (black slats over front wheels!)
    for (let k = 0; k < 3; k++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.25, 0.7), carbonMat);
      slat.position.set(s * 12.4, 12.22, -22.2 + k * 1.25);
      body.add(slat);
    }

    // Side fender trailing extractor behind front wheel arch
    const fenderLouver = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.4, 1.5), carbonMat);
    fenderLouver.position.set(s * 14.7, 7.2, -13.6);
    fenderLouver.rotation.x = 0.22;
    body.add(fenderLouver);

    // Side RS rear quarter scoop ahead of rear wheels
    const sideScoop = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.2, 2.8), carbonMat);
    sideScoop.position.set(s * 14.7, 7.6, 9.8);
    body.add(sideScoop);

    // Lower black carbon rocker side skirt
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 26.5), carbonMat);
    skirt.position.set(s * 14.3, 2.05, -1.2);
    body.add(skirt);
  }

  // Rear ducktail lip & center carbon engine decklid grill
  const ducktail = new THREE.Mesh(
    H.extrudeZY(
      [
        [29.5, 13.0],
        [33.8, 13.85],
        [33.2, 14.4],
        [29.2, 13.5],
      ],
      22.0,
      { bevelSize: 0.16 },
    ),
    bodyPlainMat,
  );
  body.add(ducktail);

  const deckGrille = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.45, 7.4), carbonMat);
  deckGrille.position.set(0, 14.2, 24.5);
  body.add(deckGrille);

  // ------------------------------------------------------------------
  // SUB-WORKER 2: Iconic 911 Teardrop Greenhouse & Wing Mirrors
  // ------------------------------------------------------------------
  const glass = new THREE.Group();

  // Swept front windshield
  const wsShape = H.extrudeXY(
    [
      [-10.8, -5.2],
      [10.8, -5.2],
      [8.6, 5.2],
      [-8.6, 5.2],
    ],
    0.35,
    { bevelSize: 0.08 },
  );
  const wsMesh = new THREE.Mesh(wsShape, glassMat);
  wsMesh.position.set(0, 15.85, -5.7);
  wsMesh.rotation.x = Math.atan2(10.6, 6.2);
  glass.add(wsMesh);

  // Sleek black A-pillar windshield edge seals
  for (const s of [-1, 1]) {
    const aPillar = new THREE.Mesh(
      H.tubeCurve(
        [
          [s * 11.2, 12.6, -10.8],
          [s * 9.8, 16.0, -5.4],
          [s * 8.6, 18.7, 0.3],
        ],
        0.46,
        { tubularSegments: 16, radialSegments: 10 },
      ),
      glossBlackMat,
    );
    glass.add(aPillar);
  }

  // Iconic 911 teardrop crescent side windows (H.extrudeZY)
  for (const s of [-1, 1]) {
    const swGroup = new THREE.Group();
    swGroup.position.set(s * 12.4, 15.1, 0);
    swGroup.rotation.z = s * 0.46;
    const teardrop = new THREE.Mesh(
      H.extrudeZY(
        [
          [-8.8, -1.9],
          [11.2, -1.2],
          [13.4, -0.4],
          [10.6, 1.3],
          [4.2, 3.05],
          [-0.4, 3.1],
        ],
        0.55,
        { bevelSize: 0.08 },
      ),
      glassMat,
    );
    swGroup.add(teardrop);
    const bBar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 3.8, 0.7), glossBlackMat);
    bBar.position.set(0, 0.6, 4.6);
    swGroup.add(bBar);
    glass.add(swGroup);
  }

  // Fastback curved rear window
  const rwMesh = new THREE.Mesh(
    H.extrudeXY(
      [
        [-8.4, -6.2],
        [8.4, -6.2],
        [9.6, 6.2],
        [-9.6, 6.2],
      ],
      0.38,
      { bevelSize: 0.08 },
    ),
    glassMat,
  );
  rwMesh.position.set(0, 16.5, 14.5);
  rwMesh.rotation.x = -Math.atan2(12.2, 4.1);
  glass.add(rwMesh);

  // Sculpted GT3 RS aero wing mirrors
  const trim = new THREE.Group();
  for (const s of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 0.9), glossBlackMat);
    stalk.position.set(s * 14.2, 12.1, -7.8);
    trim.add(stalk);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 1.8), bodyPlainMat);
    cap.position.set(s * 15.3, 12.6, -7.6);
    cap.rotation.y = s * -0.18;
    trim.add(cap);
  }

  // ------------------------------------------------------------------
  // SUB-WORKER 3: Porsche Oval Frog-Eye Headlights, Splitter & Front Intakes
  // ------------------------------------------------------------------
  const splitter = new THREE.Mesh(
    H.beveledExtrude(
      [
        [-13.4, -35.8],
        [13.4, -35.8],
        [14.4, -30.5],
        [-14.4, -30.5],
      ],
      0.75,
      { axis: "y", bevelSize: 0.16 },
    ),
    carbonMat,
  );
  splitter.position.set(0, 1.9, 0);
  trim.add(splitter);

  // Center front radiator grille & left/right cooling mouths
  const centerIntake = new THREE.Mesh(new THREE.BoxGeometry(13.8, 2.8, 0.9), glossBlackMat);
  centerIntake.position.set(0, 4.1, -35.25);
  trim.add(centerIntake);

  for (const s of [-1, 1]) {
    const sideIntake = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.8, 1.0), glossBlackMat);
    sideIntake.position.set(s * 10.6, 4.2, -34.2);
    sideIntake.rotation.y = s * -0.22;
    trim.add(sideIntake);

    // Classic Porsche oval/round PDLS frog-eye headlight cleanly proud of raised fender curve
    const hlGroup = new THREE.Group();
    hlGroup.position.set(s * 10.35, 10.45, -30.55);
    hlGroup.rotation.order = "YXZ";
    hlGroup.rotation.y = s * -0.2;
    hlGroup.rotation.x = -0.52;

    const hlBezel = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.95, 0.7, 24), glossBlackMat);
    hlGroup.add(hlBezel);
    const hlChrome = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.78, 24), chromeMat);
    hlGroup.add(hlChrome);
    const hlGlass = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.48, 0.88, 24), headLensMat);
    hlGroup.add(hlGlass);
    trim.add(hlGroup);
  }

  // ------------------------------------------------------------------
  // SUB-WORKER 4: Full-Width Rear Lightbar, Twin Exhausts, Diffuser & Swan-Neck RS Wing
  // ------------------------------------------------------------------
  const lightHousing = new THREE.Mesh(new THREE.BoxGeometry(24.6, 0.95, 0.7), glossBlackMat);
  lightHousing.position.set(0, 11.15, 34.95);
  trim.add(lightHousing);

  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(24.0, 0.48, 0.8), tailLightbarMat);
  lightBar.position.set(0, 11.15, 35.05);
  trim.add(lightBar);

  // Rear carbon diffuser tucked cleanly into curved bumper contour
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(20.6, 2.8, 2.0), carbonMat);
  diffuser.position.set(0, 3.4, 33.15);
  diffuser.rotation.x = -0.16;
  trim.add(diffuser);
  for (const fx of [-6.4, -4.2, 4.2, 6.4]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.3, 1.5), glossBlackMat);
    fin.position.set(fx, 3.1, 33.8);
    trim.add(fin);
  }
  for (const exX of [-1.45, 1.45]) {
    const pipe = new THREE.Mesh(
      H.latheAxis(
        [
          [0.95, 0],
          [0.98, 2.0],
          [0.8, 2.1],
          [0.75, 0.4],
        ],
        { axis: "z", sections: 20 },
      ),
      chromeMat,
    );
    pipe.position.set(exX, 3.4, 32.8);
    trim.add(pipe);
    const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.5, 14), glossBlackMat);
    bore.rotation.x = Math.PI / 2;
    bore.position.set(exX, 3.4, 34.6);
    trim.add(bore);
  }

  // Tall signature Porsche 911 GT3 RS SWAN-NECK rear wing (top edge at ~20.5mm roof height!)
  const wingBlade = new THREE.Mesh(
    H.extrudeZY(
      [
        [27.8, 19.35],
        [34.6, 20.1],
        [34.9, 20.65],
        [28.1, 19.95],
      ],
      28.4,
      { bevelSize: 0.2 },
    ),
    carbonMat,
  );
  trim.add(wingBlade);

  for (const s of [-1, 1]) {
    // Large RS wing endplates
    const endplate = new THREE.Mesh(
      H.extrudeZY(
        [
          [27.4, 17.6],
          [35.4, 18.8],
          [35.2, 20.9],
          [27.6, 20.2],
        ],
        0.55,
        { bevelSize: 0.1 },
      ),
      carbonMat,
    );
    endplate.position.set(s * 14.1, 0, 0);
    trim.add(endplate);

    // Swan-neck top-mounted curved upright pylons (curving OVER top edge of wing down to decklid!)
    const pylon = new THREE.Mesh(
      H.tubeCurve(
        [
          [s * 6.0, 14.0, 22.8],
          [s * 6.0, 18.4, 25.4],
          [s * 6.0, 20.95, 29.2],
          [s * 6.0, 19.9, 31.2],
        ],
        0.55,
        { tubularSegments: 16, radialSegments: 10 },
      ),
      carbonMat,
    );
    trim.add(pylon);
  }

  // ------------------------------------------------------------------
  // SUB-WORKER 5: Staggered 10-Spoke Center-Lock Wheels, Brakes & Floor Pan
  // ------------------------------------------------------------------
  const chassis = new THREE.Group();
  const floorPan = new THREE.Mesh(new THREE.BoxGeometry(25.8, 1.1, 61.0), carbonMat);
  floorPan.position.set(0, 2.0, -0.5);
  chassis.add(floorPan);

  const wheels = new THREE.Group();
  const calMat = new THREE.MeshStandardMaterial({ color: 0xe62020, roughness: 0.3, metalness: 0.5 });
  const wheelCfg = [
    { x: -SPEC.trackF, y: SPEC.rF, z: SPEC.wfZ, r: SPEC.rF, w: SPEC.wF },
    { x: SPEC.trackF, y: SPEC.rF, z: SPEC.wfZ, r: SPEC.rF, w: SPEC.wF },
    { x: -SPEC.trackR, y: SPEC.rR, z: SPEC.wrZ, r: SPEC.rR, w: SPEC.wR },
    { x: SPEC.trackR, y: SPEC.rR, z: SPEC.wrZ, r: SPEC.rR, w: SPEC.wR },
  ];
  for (const wc of wheelCfg) {
    H.addWheel(wheels, {
      x: wc.x,
      y: wc.y,
      z: wc.z,
      radius: wc.r,
      width: wc.w,
      spokeCount: 10,
      rimColor: 0xb8bec6,
      rimMetalness: 0.88,
      rimRoughness: 0.24,
      rimLipColor: 0xd9dee5,
    });
    const cal = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.0, 1.4), calMat);
    cal.position.set(wc.x * 0.94, wc.y + 0.4, wc.z + (wc.z < 0 ? 1.6 : -1.6));
    wheels.add(cal);
  }

  return H.finalizeCar({ body, glass, wheels, chassis, trim });
}
