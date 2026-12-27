function buildCar(THREE, H) {
  const bodyGroup = new THREE.Group();
  const glassGroup = new THREE.Group();
  const wheelsGroup = new THREE.Group();
  const chassisGroup = new THREE.Group();
  const trimGroup = new THREE.Group();
  const engineGroup = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x181a1e,
    roughness: 0.65,
    metalness: 0.25
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x111316,
    roughness: 0.7,
    metalness: 0.3
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdc143c,
    emissive: 0x3d050c,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.88,
    transmission: 0.6
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x0a0a0a,
    roughness: 0.8,
    metalness: 0.1
  });
  const jetMat = new THREE.MeshStandardMaterial({
    color: 0x2c3038,
    roughness: 0.4,
    metalness: 0.7
  });

  const stations = [
    { z: -36, halfWidthBottom: 3.5, halfWidthBelt: 4.5, halfWidthTop: 3.0, yBottom: 0.5, yBelt: 4.0, yTop: 7.5, crown: 0.0 },
    { z: -22, halfWidthBottom: 7.0, halfWidthBelt: 9.0, halfWidthTop: 6.0, yBottom: 0.5, yBelt: 7.5, yTop: 11.5, crown: 0.1 },
    { z: -8,  halfWidthBottom: 11.0, halfWidthBelt: 13.0, halfWidthTop: 9.5, yBottom: 0.5, yBelt: 11.0, yTop: 16.5, crown: 0.2 },
    { z: 6,   halfWidthBottom: 13.5, halfWidthBelt: 15.5, halfWidthTop: 11.0, yBottom: 0.5, yBelt: 12.0, yTop: 18.0, crown: 0.2 },
    { z: 20,  halfWidthBottom: 15.0, halfWidthBelt: 17.0, halfWidthTop: 12.5, yBottom: 0.5, yBelt: 11.0, yTop: 15.0, crown: 0.1 },
    { z: 36,  halfWidthBottom: 14.0, halfWidthBelt: 15.0, halfWidthTop: 11.0, yBottom: 0.5, yBelt: 9.5, yTop: 13.0, crown: 0.0 }
  ];
  const bodyGeom = H.sculptLoft(stations, { subdivisions: 32, radialSegments: 16, creased: true });
  const bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);
  bodyGroup.add(bodyMesh);

  const sideArmorPts = [
    [-32, 2], [-20, 8], [10, 10], [32, 7], [32, 1], [-32, 1]
  ];
  const leftPodGeom = H.beveledExtrude(sideArmorPts, 3.5, { axis: 'x', bevelSize: 0.3, bevelSegments: 2 });
  const leftPod = new THREE.Mesh(leftPodGeom, armorMat);
  leftPod.position.set(-15, 0, 0);
  bodyGroup.add(leftPod);

  const rightPod = new THREE.Mesh(leftPodGeom, armorMat);
  rightPod.position.set(15, 0, 0);
  bodyGroup.add(rightPod);

  const glassPts = [
    [-8, 11], [8, 11], [6, 16.8], [-6, 16.8]
  ];
  const windshieldGeom = H.beveledExtrude(glassPts, 18, { axis: 'z', bevelSize: 0.2, bevelSegments: 1 });
  const windshield = new THREE.Mesh(windshieldGeom, glassMat);
  windshield.position.set(0, 0, -3.5);
  glassGroup.add(windshield);

  const roofGlassPts = [
    [-6, 17], [6, 17], [5, 18.2], [-5, 18.2]
  ];
  const roofGlassGeom = H.beveledExtrude(roofGlassPts, 14, { axis: 'z', bevelSize: 0.1, bevelSegments: 1 });
  const roofGlass = new THREE.Mesh(roofGlassGeom, glassMat);
  roofGlass.position.set(0, 0, 5);
  glassGroup.add(roofGlass);

  H.addWheel(wheelsGroup, { x: -13.5, y: 5.0, z: -23, radius: 5.2, width: 4.5, spokeCount: 6, rimColor: 0x111111, rimMetalness: 0.8, rimRoughness: 0.2, rimLipColor: 0xdc143c });
  H.addWheel(wheelsGroup, { x: 13.5, y: 5.0, z: -23, radius: 5.2, width: 4.5, spokeCount: 6, rimColor: 0x111111, rimMetalness: 0.8, rimRoughness: 0.2, rimLipColor: 0xdc143c });
  H.addWheel(wheelsGroup, { x: -16.5, y: 8.5, z: 22, radius: 8.5, width: 9.0, spokeCount: 6, rimColor: 0x111111, rimMetalness: 0.8, rimRoughness: 0.2, rimLipColor: 0xdc143c });
  H.addWheel(wheelsGroup, { x: 16.5, y: 8.5, z: 22, radius: 8.5, width: 9.0, spokeCount: 6, rimColor: 0x111111, rimMetalness: 0.8, rimRoughness: 0.2, rimLipColor: 0xdc143c });

  const chassisPts = [
    [-12, 1], [12, 1], [14, 35], [-14, 35]
  ];
  const chassisGeom = H.beveledExtrude(chassisPts, 1.2, { axis: 'y', bevelSize: 0.2, bevelSegments: 1 });
  const chassisMesh = new THREE.Mesh(chassisGeom, trimMat);
  chassisMesh.position.set(0, 0.6, 0);
  chassisGroup.add(chassisMesh);

  const finPts = [
    [0, 13], [6, 13], [8, 8], [0, 8]
  ];
  const finGeom = H.beveledExtrude(finPts, 1.5, { axis: 'z', bevelSize: 0.2, bevelSegments: 1 });
  const leftFin = new THREE.Mesh(finGeom, armorMat);
  leftFin.position.set(-10, 3, 30);
  trimGroup.add(leftFin);

  const rightFin = new THREE.Mesh(finGeom, armorMat);
  rightFin.position.set(10, 3, 30);
  trimGroup.add(rightFin);

  const nozzleProfile = [
    [0, 6], [4, 6], [5, 4], [3, 2], [0, 2]
  ];
  const nozzleGeom = H.latheAxis(nozzleProfile, { axis: 'z', sections: 24 });
  const nozzleMesh = new THREE.Mesh(nozzleGeom, jetMat);
  nozzleMesh.position.set(0, 8.5, 37);
  engineGroup.add(nozzleMesh);

  return H.finalizeCar({
    body: bodyGroup,
    glass: glassGroup,
    wheels: wheelsGroup,
    chassis: chassisGroup,
    trim: trimGroup,
    engine: engineGroup
  });
}
