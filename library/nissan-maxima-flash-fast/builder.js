function buildCar(THREE, H) {
  const bodyGroup = new THREE.Group();
  const glassGroup = new THREE.Group();
  const wheelsGroup = new THREE.Group();
  const chassisGroup = new THREE.Group();
  const trimGroup = new THREE.Group();
  const engineGroup = new THREE.Group();

  const paintMat = new THREE.MeshStandardMaterial({
    color: 0x111215,
    metalness: 0.85,
    roughness: 0.28
  });

  const texture = H.makeColorTexture(1024, (ctx, w, h) => {
    ctx.fillStyle = '#111215';
    ctx.fillRect(0, 0, w, h);

    // Side tampo decals (K&N, NISSAN, stripes)
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(600, 420, 220, 45);
    ctx.fillStyle = '#c92a2a';
    ctx.fillRect(580, 475, 260, 20);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(580, 500, 260, 20);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillText('K&N', 620, 455);
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('MWG  NISSAN', 600, 560);
  });

  paintMat.map = texture;

  // Loft body stations for boxy 80s wagon
  const stations = [
    { z: -36, halfWidthBottom: 9.0,  halfWidthBelt: 10.0, halfWidthTop: 9.0,  yBottom: 2.0, yBelt: 12.0, yTop: 18.0, crown: 0.1 },
    { z: -26, halfWidthBottom: 11.0, halfWidthBelt: 12.5, halfWidthTop: 11.5, yBottom: 1.5, yBelt: 12.5, yTop: 19.0, crown: 0.1 },
    { z: -10, halfWidthBottom: 12.5, halfWidthBelt: 13.2, halfWidthTop: 12.0, yBottom: 1.2, yBelt: 13.0, yTop: 20.0, crown: 0.1 },
    { z: 4,   halfWidthBottom: 12.5, halfWidthBelt: 13.2, halfWidthTop: 12.0, yBottom: 1.2, yBelt: 13.0, yTop: 20.0, crown: 0.1 },
    { z: 18,  halfWidthBottom: 12.0, halfWidthBelt: 12.8, halfWidthTop: 11.5, yBottom: 1.5, yBelt: 12.8, yTop: 19.5, crown: 0.1 },
    { z: 32,  halfWidthBottom: 11.5, halfWidthBelt: 12.0, halfWidthTop: 10.5, yBottom: 2.0, yBelt: 12.0, yTop: 18.5, crown: 0.2 }
  ];

  const bodyGeom = H.sculptLoft(stations, {
    subdivisions: 48,
    radialSegments: 20,
    creased: true,
    wheelArches: [
      { z: -21, radius: 4.8, yCenter: 4.2 },
      { z:  21, radius: 4.8, yCenter: 4.2 }
    ],
    offsetX: 0
  });
  H.applyBoxUVs(bodyGeom);

  const bodyMesh = new THREE.Mesh(bodyGeom, paintMat);
  bodyGroup.add(bodyMesh);

  // Glass tint + protrusion
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x182028,
    metalness: 0.1,
    roughness: 0.1,
    transmission: 0.7,
    transparent: true,
    opacity: 0.85
  });

  const windshieldGeom = H.extrudeXY([
    [-10.5, 13.5],
    [ 10.5, 13.5],
    [ 9.5,  19.5],
    [-9.5,  19.5]
  ], 0.6);
  const windshield = new THREE.Mesh(windshieldGeom, glassMat);
  windshield.position.set(0, 0, -11);
  glassGroup.add(windshield);

  const sideGlassGeom = H.extrudeZY([
    [-20, 13.5],
    [-6,  13.5],
    [-8,  19.0],
    [-18, 19.0]
  ], 26.8);
  const sideGlass = new THREE.Mesh(sideGlassGeom, glassMat);
  glassGroup.add(sideGlass);

  // Front Splitter and Bumper
  const bumperMat = new THREE.MeshStandardMaterial({
    color: 0xeeeeee,
    metalness: 0.4,
    roughness: 0.3
  });
  const splitterGeom = H.extrudeXY([
    [-13.5, 1.5],
    [ 13.5, 1.5],
    [ 13.5, 7.5],
    [-13.5, 7.5]
  ], 4.5);
  const bumperMesh = new THREE.Mesh(splitterGeom, bumperMat);
  bumperMesh.position.set(0, 0, -37.5);
  trimGroup.add(bumperMesh);

  const frontLipGeom = H.extrudeXY([
    [-14.5, 0.5],
    [ 14.5, 0.5],
    [ 14.5, 2.5],
    [-14.5, 2.5]
  ], 6.5);
  const blackLip = new THREE.Mesh(frontLipGeom, new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9 }));
  blackLip.position.set(0, 0, -36.5);
  trimGroup.add(blackLip);

  // Rear Roof Spoiler Wing
  const wingGeom = H.extrudeZY([
    [31, 18.5],
    [36, 20.0],
    [35, 21.0],
    [30, 19.5]
  ], 23.0);
  const wingMesh = new THREE.Mesh(wingGeom, paintMat);
  trimGroup.add(wingMesh);

  // Engine bay details exposed through cut hood
  const engineBlockGeom = new THREE.BoxGeometry(10, 4, 12);
  const engineMat = new THREE.MeshStandardMaterial({ color: 0x333a42, metalness: 0.8, roughness: 0.4 });
  const engineBlock = new THREE.Mesh(engineBlockGeom, engineMat);
  engineBlock.position.set(0, 14.5, -20);
  engineGroup.add(engineBlock);

  const pipeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-4, 15, -24),
    new THREE.Vector3(-2, 17, -20),
    new THREE.Vector3( 0, 15, -16)
  ]);
  const pipeGeom = new THREE.TubeGeometry(pipeCurve, 16, 0.6, 8, false);
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.9, roughness: 0.1 });
  const intakePipe = new THREE.Mesh(pipeGeom, pipeMat);
  engineGroup.add(intakePipe);

  // Wheels: 3-spoke deep dish JDM style
  const wheelOpts = {
    radius: 4.8,
    width: 3.5,
    spokeCount: 3,
    rimColor: 0xffffff,
    rimMetalness: 0.1,
    rimRoughness: 0.1,
    rimLipColor: 0xffffff
  };

  H.addWheel(wheelsGroup, { x: -14.2, y: 4.8, z: -21, ...wheelOpts });
  H.addWheel(wheelsGroup, { x:  14.2, y: 4.8, z: -21, ...wheelOpts });
  H.addWheel(wheelsGroup, { x: -14.2, y: 4.8, z:  21, ...wheelOpts });
  H.addWheel(wheelsGroup, { x:  14.2, y: 4.8, z:  21, ...wheelOpts });

  // Underbody Chassis
  const chassisGeom = new THREE.BoxGeometry(24.5, 1.2, 68);
  const chassisMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8 });
  const chassisMesh = new THREE.Mesh(chassisGeom, chassisMat);
  chassisMesh.position.set(0, 0.8, 0);
  chassisGroup.add(chassisMesh);

  return H.finalizeCar({
    body: bodyGroup,
    glass: glassGroup,
    wheels: wheelsGroup,
    chassis: chassisGroup,
    trim: trimGroup,
    engine: engineGroup
  });
}
