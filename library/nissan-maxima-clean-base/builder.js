function buildCar(THREE, H) {
  const bodyGroup = new THREE.Group();
  const glassGroup = new THREE.Group();
  const wheelsGroup = new THREE.Group();
  const chassisGroup = new THREE.Group();
  const trimGroup = new THREE.Group();
  const engineGroup = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.3, metalness: 0.2 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x223344, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.7, transmission: 0.6 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.2, metalness: 0.9 });
  const matteBlackMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8, metalness: 0.1 });
  const splitterMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5, metalness: 0.1 });
  const engineMat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.4, metalness: 0.8 });

  const bodyStations = [
    { z: -36, halfWidthBottom: 8, halfWidthBelt: 8, halfWidthTop: 7, yBottom: 1, yBelt: 8, yTop: 14, crown: 0 },
    { z: -25, halfWidthBottom: 11, halfWidthBelt: 11, halfWidthTop: 10, yBottom: 1, yBelt: 9, yTop: 16, crown: 0.2 },
    { z: -10, halfWidthBottom: 12, halfWidthBelt: 12, halfWidthTop: 10, yBottom: 1, yBelt: 10, yTop: 18, crown: 0.3 },
    { z: 5, halfWidthBottom: 12, halfWidthBelt: 12, halfWidthTop: 10, yBottom: 1, yBelt: 10, yTop: 18, crown: 0.3 },
    { z: 20, halfWidthBottom: 12, halfWidthBelt: 12, halfWidthTop: 10, yBottom: 1, yBelt: 10, yTop: 17, crown: 0.2 },
    { z: 36, halfWidthBottom: 11, halfWidthBelt: 11, halfWidthTop: 9, yBottom: 1, yBelt: 9, yTop: 15, crown: 0 }
  ];

  const bodyGeom = H.sculptLoft(bodyStations, {
    subdivisions: 32,
    radialSegments: 16,
    creased: true,
    wheelArches: [
      { z: -15, radius: 5.5, yCenter: 4 },
      { z: 15, radius: 5.5, yCenter: 4 }
    ]
  });
  const bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);
  bodyGroup.add(bodyMesh);

  const glassGeom = H.extrudeZY([
    [-18, 10], [-12, 17], [12, 17], [18, 15], [18, 10]
  ], 19, { bevelSize: 0.2 });
  const glassMesh = new THREE.Mesh(glassGeom, glassMat);
  glassMesh.position.set(0, 0, 0);
  glassGroup.add(glassMesh);

  const chassisGeom = new THREE.BoxGeometry(24, 2, 70);
  const chassisMesh = new THREE.Mesh(chassisGeom, matteBlackMat);
  chassisMesh.position.set(0, 0.5, 0);
  chassisGroup.add(chassisMesh);

  const splitterGeom = new THREE.BoxGeometry(26, 0.8, 8);
  const splitterMesh = new THREE.Mesh(splitterGeom, splitterMat);
  splitterMesh.position.set(0, 1.2, -37);
  trimGroup.add(splitterMesh);

  const bumperGeom = new THREE.BoxGeometry(24, 3, 3);
  const bumperMesh = new THREE.Mesh(bumperGeom, chromeMat);
  bumperMesh.position.set(0, 3.5, -36.5);
  trimGroup.add(bumperMesh);

  const spoilerGeom = new THREE.BoxGeometry(22, 1, 5);
  const spoilerMesh = new THREE.Mesh(spoilerGeom, bodyMat);
  spoilerMesh.position.set(0, 16.5, 36);
  trimGroup.add(spoilerMesh);

  const engineBlockGeom = new THREE.BoxGeometry(8, 4, 10);
  const engineBlock = new THREE.Mesh(engineBlockGeom, engineMat);
  engineBlock.position.set(0, 15, -24);
  engineGroup.add(engineBlock);

  const wheelParams = {
    radius: 5.2,
    width: 3.5,
    spokeCount: 3,
    rimColor: 0xffffff,
    rimMetalness: 0.2,
    rimRoughness: 0.3,
    rimLipColor: 0xcccccc
  };

  H.addWheel(wheelsGroup, { x: -13.5, y: 5.2, z: -15, ...wheelParams });
  H.addWheel(wheelsGroup, { x: 13.5, y: 5.2, z: -15, ...wheelParams });
  H.addWheel(wheelsGroup, { x: -13.5, y: 5.2, z: 15, ...wheelParams });
  H.addWheel(wheelsGroup, { x: 13.5, y: 5.2, z: 15, ...wheelParams });

  return H.finalizeCar({
    body: bodyGroup,
    glass: glassGroup,
    wheels: wheelsGroup,
    chassis: chassisGroup,
    trim: trimGroup,
    engine: engineGroup
  });
}
