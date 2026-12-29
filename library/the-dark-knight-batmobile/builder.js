function buildCar(THREE, H) {
  // The Dark Knight Batmobile (Tumbler Prototype) — calibrated to Tumbler Blueprint (15'6" x 9'6") + JJL13-N7C5
  // Coordinate system: -Z = FRONT, +Z = REAR, +Y = UP, X = 0 center, tires rest at y = 0
  // 1:64 scale: L ~ 73.8 mm (z: -34.5..+39.0), total width across rear duals ~ 43.2 mm, H ~ 23.0 mm
  const SPEC = {
    rF: 7.3,
    wF: 8.4,
    xF: 14.0,
    zF: -24.5,
    rR: 11.2,
    wR: 5.2,
    xROut: 18.8,
    xRIn: 11.4,
    zR: 23.2,
  };

  // Matte stealth black Batmobile armor matching JJL13-N7C5
  const armorTex = H.makeColorTexture(1024, (ctx, w, h) => {
    ctx.fillStyle = "#14161b";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
    ctx.lineWidth = 3;
    for (let y = 60; y < h; y += 90) {
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(w - 40, y);
      ctx.stroke();
    }
    for (let x = 80; x < w; x += 120) {
      ctx.beginPath();
      ctx.moveTo(x, 40);
      ctx.lineTo(x, h - 40);
      ctx.stroke();
    }
  });

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: armorTex,
    roughness: 0.72,
    metalness: 0.1,
    clearcoat: 0.06,
  });

  const armorPlainMat = new THREE.MeshStandardMaterial({
    color: 0x15181e,
    roughness: 0.74,
    metalness: 0.1,
  });

  const frameSteelMat = new THREE.MeshStandardMaterial({
    color: 0x353b44,
    roughness: 0.45,
    metalness: 0.68,
  });

  const turbineMetalMat = new THREE.MeshStandardMaterial({
    color: 0x4b535e,
    roughness: 0.34,
    metalness: 0.82,
  });

  // Iconic JJL13 translucent crimson-red armored canopy windshield
  const crimsonGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd11928,
    emissive: 0x380308,
    emissiveIntensity: 0.45,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.88,
    clearcoat: 0.95,
  });

  const darkCoreMat = new THREE.MeshStandardMaterial({
    color: 0x101216,
    roughness: 0.85,
  });

  // ------------------------------------------------------------------
  // SUB-WORKER 1: Narrow Nose Bridge + Faceted Central Cockpit Hull
  // ------------------------------------------------------------------
  const body = new THREE.Group();
  const hullStations = [
    // Narrow armored center nose cone between exposed front knobby tires
    { z: -34.0, halfWidthBottom: 3.4, halfWidthBelt: 4.1, halfWidthTop: 3.2, yBottom: 4.5, yBelt: 7.2,  yTop: 8.8,  crown: 0.0 },
    { z: -26.5, halfWidthBottom: 4.0, halfWidthBelt: 4.6, halfWidthTop: 3.8, yBottom: 4.2, yBelt: 9.2,  yTop: 11.4, crown: 0.0 },
    // Behind front axle: flares sharply outward into armored side sponsons
    { z: -15.5, halfWidthBottom: 5.5, halfWidthBelt: 9.5, halfWidthTop: 8.2, yBottom: 4.0, yBelt: 11.2, yTop: 14.6, crown: 0.0 },
    { z: -6.5,  halfWidthBottom: 14.5, halfWidthBelt: 18.0, halfWidthTop: 13.0, yBottom: 3.6, yBelt: 13.5, yTop: 18.2, crown: 0.0 },
    // Peak stealth cockpit crest
    { z: 3.5,   halfWidthBottom: 16.5, halfWidthBelt: 19.2, halfWidthTop: 12.6, yBottom: 3.8, yBelt: 14.6, yTop: 20.6, crown: 0.0 },
    { z: 12.0,  halfWidthBottom: 16.0, halfWidthBelt: 18.5, halfWidthTop: 11.5, yBottom: 4.5, yBelt: 15.2, yTop: 21.2, crown: 0.0 },
    // Tapers smoothly between inner tandem rear tires toward jet turbine housing
    { z: 20.5,  halfWidthBottom: 7.2, halfWidthBelt: 8.4, halfWidthTop: 7.6,  yBottom: 6.2, yBelt: 14.8, yTop: 19.5, crown: 0.0 },
    { z: 32.0,  halfWidthBottom: 5.8, halfWidthBelt: 6.8, halfWidthTop: 5.4,  yBottom: 7.0, yBelt: 13.6, yTop: 16.8, crown: 0.0 },
  ];
  const coreGeom = H.sculptLoft(hullStations, {
    subdivisions: 44,
    radialSegments: 14,
    creased: true,
  });
  H.applyBoxUVs(coreGeom);
  body.add(new THREE.Mesh(coreGeom, armorMat));

  // Signature angular outboard flank armor plates ahead of rear duals (Top Elevation blueprint)
  for (const s of [-1, 1]) {
    const flankShield = new THREE.Mesh(
      H.extrudeZY(
        [
          [-16.5, 4.5],
          [8.5, 4.2],
          [11.0, 14.5],
          [-2.0, 17.8],
          [-13.5, 11.2],
        ],
        2.6,
        { bevelSize: 0.25 },
      ),
      armorPlainMat,
    );
    flankShield.position.set(s * 17.8, 0, 0);
    flankShield.rotation.z = s * 0.22;
    body.add(flankShield);

    // Lower forward nose cowl winglet strakes
    const cowlStrake = new THREE.Mesh(
      H.extrudeZY(
        [
          [-32.5, 5.4],
          [-19.5, 6.2],
          [-18.0, 12.6],
          [-28.5, 10.6],
        ],
        1.6,
        { bevelSize: 0.16 },
      ),
      armorPlainMat,
    );
    cowlStrake.position.set(s * 5.1, 0, 0);
    cowlStrake.rotation.y = s * -0.12;
    body.add(cowlStrake);
  }

  // ------------------------------------------------------------------
  // SUB-WORKER 2: Faceted Crimson Windshield Canopy & Spine Armor
  // ------------------------------------------------------------------
  const glass = new THREE.Group();

  // Left & Right faceted crimson canopy windshields flush along armored nose spine
  for (const s of [-1, 1]) {
    const facet = new THREE.Mesh(
      H.extrudeXY(
        [
          [0, -2.6],
          [6.2, -2.1],
          [4.8, 2.3],
          [0.4, 2.5],
        ],
        0.55,
        { bevelSize: 0.1 },
      ),
      crimsonGlassMat,
    );
    facet.position.set(s * 4.2, 16.0, -10.8);
    facet.rotation.order = "YXZ";
    facet.rotation.y = s * 0.44;
    facet.rotation.x = 0.88;
    if (s < 0) facet.scale.x = -1;
    glass.add(facet);

    const sidePort = new THREE.Mesh(
      H.extrudeZY(
        [
          [-8.0, 15.2],
          [4.5, 16.4],
          [3.5, 19.2],
          [-6.5, 17.6],
        ],
        0.65,
        { bevelSize: 0.08 },
      ),
      crimsonGlassMat,
    );
    sidePort.position.set(s * 11.4, 0, 0);
    sidePort.rotation.z = s * 0.35;
    glass.add(sidePort);
  }

  // Iconic central crimson wedge aperture between front armor shields
  const noseCrimson = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.0, 1.0), crimsonGlassMat);
  noseCrimson.position.set(0, 10.7, -27.2);
  noseCrimson.rotation.x = 0.42;
  glass.add(noseCrimson);

  // Flush armored canopy spine sitting cleanly between windshields (-0.28 tilts top down toward -Z nose)
  const spineBar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.0, 16.0), armorPlainMat);
  spineBar.position.set(0, 16.3, -10.5);
  spineBar.rotation.x = -0.34;
  glass.add(spineBar);

  // ------------------------------------------------------------------
  // SUB-WORKER 3: Forward Suspension A-Arms, Jet Turbine Nozzle & 6 Dorsal Stealth Fins
  // ------------------------------------------------------------------
  const trim = new THREE.Group();

  // Heavy forward suspension fork beams holding open front knobby tires (Top & Front Elevation!)
  for (const s of [-1, 1]) {
    const upperArm = new THREE.Mesh(
      H.tubeCurve(
        [
          [s * 4.2, 10.6, -24.5],
          [s * 9.5, 9.2, -25.2],
          [s * SPEC.xF, SPEC.rF + 0.5, SPEC.zF],
        ],
        1.05,
        { tubularSegments: 12, radialSegments: 10 },
      ),
      frameSteelMat,
    );
    trim.add(upperArm);

    const lowerArm = new THREE.Mesh(
      H.tubeCurve(
        [
          [s * 4.5, 6.2, -19.5],
          [s * 10.0, 6.8, -22.5],
          [s * SPEC.xF, SPEC.rF - 0.5, SPEC.zF],
        ],
        1.15,
        { tubularSegments: 12, radialSegments: 10 },
      ),
      frameSteelMat,
    );
    trim.add(lowerArm);

    // Front inner wheel-hub shield pods framing tires
    const podArm = new THREE.Mesh(new THREE.BoxGeometry(2.0, 3.2, 8.5), armorPlainMat);
    podArm.position.set(s * 8.2, 9.5, -24.5);
    trim.add(podArm);
  }

  // Iconic central rear jet turbine afterburner nozzle (Back Elevation blueprint!)
  const turbineCone = new THREE.Mesh(
    H.latheAxis(
      [
        [4.8, 0],
        [4.3, 4.5],
        [3.6, 7.0],
        [3.2, 7.4],
        [2.7, 3.0],
      ],
      { axis: "z", sections: 28 },
    ),
    turbineMetalMat,
  );
  turbineCone.position.set(0, 10.2, 29.8);
  trim.add(turbineCone);

  const turbineCore = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 1.5, 22), darkCoreMat);
  turbineCore.rotation.x = Math.PI / 2;
  turbineCore.position.set(0, 10.2, 36.2);
  trim.add(turbineCore);

  // Twin side hydraulic struts around turbine bay
  for (const s of [-1, 1]) {
    const rearStrut = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 10.0), frameSteelMat);
    rearStrut.position.set(s * 7.2, 15.2, 25.0);
    rearStrut.rotation.x = -0.2;
    trim.add(rearStrut);
  }

  // 4+ angled dorsal stealth tail fins flaring out above rear tires (Left & Back Elevations!)
  const finCoords = [
    { x: -11.5, z: 17.5, yaw: 0.16, roll: -0.32, yOff: 0 },
    { x: 11.5,  z: 17.5, yaw: -0.16, roll: 0.32, yOff: 0 },
    { x: -14.2, z: 24.5, yaw: 0.22, roll: -0.44, yOff: -0.8 },
    { x: 14.2,  z: 24.5, yaw: -0.22, roll: 0.44, yOff: -0.8 },
    { x: -7.2,  z: 24.0, yaw: 0.08, roll: -0.18, yOff: 0.8 },
    { x: 7.2,   z: 24.0, yaw: -0.08, roll: 0.18, yOff: 0.8 },
  ];
  for (const fc of finCoords) {
    const fin = new THREE.Mesh(
      H.extrudeZY(
        [
          [-4.5, 19.2],
          [5.5, 22.8],
          [6.8, 21.8],
          [-2.0, 18.0],
        ],
        1.25,
        { bevelSize: 0.18 },
      ),
      armorPlainMat,
    );
    fin.position.set(fc.x, fc.yOff, fc.z);
    fin.rotation.order = "YXZ";
    fin.rotation.y = fc.yaw;
    fin.rotation.z = fc.roll;
    trim.add(fin);
  }

  // ------------------------------------------------------------------
  // SUB-WORKER 4: Chassis Backbone + Exposed Front & Dual-Tandem Rear Wheels
  // ------------------------------------------------------------------
  const chassis = new THREE.Group();
  const spineFrame = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.2, 54.0), frameSteelMat);
  spineFrame.position.set(0, 4.6, 1.0);
  chassis.add(spineFrame);

  const rearAxleTube = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 40.0, 16), frameSteelMat);
  rearAxleTube.rotation.z = Math.PI / 2;
  rearAxleTube.position.set(0, SPEC.rR, SPEC.zR);
  chassis.add(rearAxleTube);

  const frontAxleTube = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 29.0, 16), frameSteelMat);
  frontAxleTube.rotation.z = Math.PI / 2;
  frontAxleTube.position.set(0, SPEC.rF, SPEC.zF);
  chassis.add(frontAxleTube);

  const wheels = new THREE.Group();
  // Front exposed oversized knobby tires (matte black 5-spoke + red rim stripe matching JJL13)
  for (const s of [-1, 1]) {
    H.addWheel(wheels, {
      x: s * SPEC.xF,
      y: SPEC.rF,
      z: SPEC.zF,
      radius: SPEC.rF,
      width: SPEC.wF,
      spokeCount: 5,
      rimColor: 0x16191e,
      rimMetalness: 0.4,
      rimRoughness: 0.55,
      rimLipColor: 0xd91f2a,
    });
  }

  // Massive dual-tandem rear wheels (inner + outer pair on left & right, touching y = 0!)
  for (const s of [-1, 1]) {
    // Outer main wheel with JJL13 5-spoke & red rim lip
    H.addWheel(wheels, {
      x: s * SPEC.xROut,
      y: SPEC.rR,
      z: SPEC.zR,
      radius: SPEC.rR,
      width: SPEC.wR,
      spokeCount: 5,
      rimColor: 0x16191e,
      rimMetalness: 0.4,
      rimRoughness: 0.55,
      rimLipColor: 0xd91f2a,
    });
    // Inner tandem super-wide tire
    H.addWheel(wheels, {
      x: s * SPEC.xRIn,
      y: SPEC.rR,
      z: SPEC.zR,
      radius: SPEC.rR,
      width: SPEC.wR,
      spokeCount: 5,
      rimColor: 0x1c2026,
      rimMetalness: 0.35,
      rimRoughness: 0.6,
    });
  }

  return H.finalizeCar({ body, glass, wheels, chassis, trim });
}
