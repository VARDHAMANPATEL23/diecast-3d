function buildCar(THREE, H) {
  const stations = [
    { z: -36, halfWidthBottom: 11, halfWidthBelt: 12, halfWidthTop: 10, yBottom: 0, yBelt: 8, yTop: 12, crown: 0 },
    { z: -28, halfWidthBottom: 12, halfWidthBelt: 13, halfWidthTop: 11, yBottom: 0, yBelt: 9, yTop: 13, crown: 0 },
    { z: -20.5, halfWidthBottom: 13, halfWidthBelt: 14, halfWidthTop: 11.5, yBottom: 0, yBelt: 10, yTop: 14, crown: 0 },
    { z: -10, halfWidthBottom: 13.5, halfWidthBelt: 14, halfWidthTop: 13, yBottom: 0, yBelt: 12, yTop: 21, crown: 0 },
    { z: 5, halfWidthBottom: 13.5, halfWidthBelt: 14, halfWidthTop: 13, yBottom: 0, yBelt: 12, yTop: 21.5, crown: 0 },
    { z: 20.5, halfWidthBottom: 13.5, halfWidthBelt: 14, halfWidthTop: 13, yBottom: 0, yBelt: 12, yTop: 21, crown: 0 },
    { z: 30, halfWidthBottom: 13, halfWidthBelt: 13.5, halfWidthTop: 12, yBottom: 0, yBelt: 10, yTop: 19, crown: 0 },
    { z: 36, halfWidthBottom: 12, halfWidthBelt: 12.5, halfWidthTop: 11, yBottom: 0, yBelt: 6, yTop: 12, crown: 0 }
  ];

  const bodyGeom = H.sculptLoft(stations, {
    subdivisions: 48,
    radialSegments: 18,
    creased: true,
    wheelArches: [
      { z: -20.5, radius: 7.0, yCenter: 6 },
      { z: 20.5, radius: 7.0, yCenter: 6 }
    ]
  });

  H.applyBoxUVs(bodyGeom);
  const bodyTex = H.makeColorTexture(1024, (ctx, w, h) => {
    ctx.fillStyle = '#151515';
    ctx.fillRect(0, 0, w, h);
    
    // Side stripes and livery
    ctx.fillStyle = '#C85A32';
    ctx.fillRect(580, 400, 380, 80);
    ctx.fillStyle = '#E88A32';
    ctx.fillRect(580, 385, 380, 12);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText('K&N', 610, 452);
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('MWG NISSAN', 610, 492);
    
    // Front grille / headlight emulation on face texture
    ctx.fillStyle = '#CCCCCC';
    ctx.fillRect(100, 420, 290, 80);
    ctx.fillStyle = '#151515';
    ctx.fillRect(120, 435, 110, 50);
    ctx.fillRect(260, 435, 110, 50);
  });

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x151515,
    metalness: 0.7,
    roughness: 0.25,
    map: bodyTex
  });

  const body = new THREE.Group();
  const bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);
  body.add(bodyMesh);

  const glass = new THREE.Group();
  const glassGeom = H.extrudeXY([
    [-11, 13], [11, 13], [12, 19.5], [-12, 19.5]
  ], 32, { bevelSize: 0.2 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1a1a1a,
    metalness: 0.1,
    roughness: 0.1,
    transmission: 0.4,
    transparent: true,
    opacity: 0.88
  });
  const glassMesh = new THREE.Mesh(glassGeom, glassMat);
  glassMesh.position.set(0, 3.2, 1);
  glass.add(glassMesh);

  const wheels = new THREE.Group();
  H.addWheel(wheels, { x: -13.5, y: 6.5, z: -20.5, radius: 6.5, width: 4.5, spokeCount: 5, rimColor: 0xffffff, rimMetalness: 0.1, rimRoughness: 0.2, rimLipColor: 0xffffff });
  H.addWheel(wheels, { x: 13.5,  y: 6.5, z: -20.5, radius: 6.5, width: 4.5, spokeCount: 5, rimColor: 0xffffff, rimMetalness: 0.1, rimRoughness: 0.2, rimLipColor: 0xffffff });
  H.addWheel(wheels, { x: -13.5, y: 6.5, z: 20.5,  radius: 6.5, width: 4.5, spokeCount: 5, rimColor: 0xffffff, rimMetalness: 0.1, rimRoughness: 0.2, rimLipColor: 0xffffff });
  H.addWheel(wheels, { x: 13.5,  y: 6.5, z: 20.5,  radius: 6.5, width: 4.5, spokeCount: 5, spokeCount: 5, rimColor: 0xffffff, rimMetalness: 0.1, rimRoughness: 0.2, rimLipColor: 0xffffff });

  const chassis = new THREE.Group();
  const chassisGeom = new THREE.BoxGeometry(26, 2, 70);
  const chassisMat = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.5, roughness: 0.5 });
  const chassisMesh = new THREE.Mesh(chassisGeom, chassisMat);
  chassisMesh.position.set(0, 1, 0);
  chassis.add(chassisMesh);

  const trim = new THREE.Group();
  // Front bumper & splitter
  const splitterGeom = new THREE.BoxGeometry(27, 1.2, 8);
  const splitterMat = new THREE.MeshStandardMaterial({ color: 0xe0e0e0, metalness: 0.8, roughness: 0.2 });
  const splitterMesh = new THREE.Mesh(splitterGeom, splitterMat);
  splitterMesh.position.set(0, 1.8, -37);
  trim.add(splitterMesh);

  // Rear roof spoiler
  const wingGeom = H.extrudeZY([
    [34, 19.5], [38, 22], [38, 23], [33, 20.5]
  ], 26, { bevelSize: 0.1 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.3 });
  const wingMesh = new THREE.Mesh(wingGeom, wingMat);
  trim.add(wingMesh);

  // Fender mirrors
  const mirrorGeom = new THREE.BoxGeometry(0.8, 0.8, 1.2);
  const mirrorMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.3 });
  const leftMirror = new THREE.Mesh(mirrorGeom, mirrorMat);
  leftMirror.position.set(-14, 14, -22);
  trim.add(leftMirror);
  const rightMirror = new THREE.Mesh(mirrorGeom, mirrorMat);
  rightMirror.position.set(14, 14, -22);
  trim.add(rightMirror);

  return H.finalizeCar({ body, glass, wheels, chassis, trim });
}
