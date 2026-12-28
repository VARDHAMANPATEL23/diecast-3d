function buildCar(THREE, H) {
  const body = new THREE.Group();
  const glass = new THREE.Group();
  const wheels = new THREE.Group();
  const chassis = new THREE.Group();
  const trim = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf3f5f8, roughness: 0.48, metalness: 0.06 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xb8c2cf, roughness: 0.1, transmission: 0.8, opacity: 0.78, transparent: true, ior: 1.5 });
  const chassisMat = new THREE.MeshStandardMaterial({ color: 0xd0d6df, roughness: 0.6, metalness: 0.1 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xdce1e8, roughness: 0.4, metalness: 0.2 });
  const engineMat = new THREE.MeshStandardMaterial({ color: 0x9aa3af, roughness: 0.3, metalness: 0.5 });

  const stations = [
    { z: -36, halfWidthBottom: 6, halfWidthBelt: 5, halfWidthTop: 3, yBottom: 0, yBelt: 4, yTop: 7, crown: 0.2 },
    { z: -26, halfWidthBottom: 11, halfWidthBelt: 10, halfWidthTop: 7, yBottom: 0, yBelt: 6, yTop: 10, crown: 0.3 },
    { z: -16, halfWidthBottom: 13, halfWidthBelt: 12, halfWidthTop: 8, yBottom: 0, yBelt: 7, yTop: 12, crown: 0.4 },
    { z: -6,  halfWidthBottom: 14, halfWidthBelt: 13, halfWidthTop: 9, yBottom: 0, yBelt: 8, yTop: 14, crown: 0.5 },
    { z: 4,   halfWidthBottom: 13, halfWidthBelt: 12, halfWidthTop: 9, yBottom: 0, yBelt: 7, yTop: 13, crown: 0.4 },
    { z: 14,  halfWidthBottom: 12, halfWidthBelt: 11, halfWidthTop: 8, yBottom: 0, yBelt: 6, yTop: 11, crown: 0.3 },
    { z: 24,  halfWidthBottom: 13, halfWidthBelt: 12, halfWidthTop: 10, yBottom: 0, yBelt: 7, yTop: 12, crown: 0.2 },
    { z: 36,  halfWidthBottom: 14, halfWidthBelt: 13, halfWidthTop: 11, yBottom: 0, yBelt: 6, yTop: 10, crown: 0.1 }
  ];
  const bodyGeom = H.sculptLoft(stations, { subdivisions: 48, radialSegments: 18, creased: false });
  const bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);
  body.add(bodyMesh);

  const splitterGeom = H.extrudeXY([[-14, 0], [14, 0], [15, 2], [-15, 2]], 10, { bevelSize: 0.2 });
  const splitter = new THREE.Mesh(splitterGeom, trimMat);
  splitter.position.set(0, 0, -34);
  trim.add(splitter);

  const engineBlockGeom = new THREE.BoxGeometry(4.5, 5.5, 7);
  const engineLeft = new THREE.Mesh(engineBlockGeom, engineMat);
  engineLeft.position.set(-6.5, 11.5, -10);
  trim.add(engineLeft);

  const engineRight = new THREE.Mesh(engineBlockGeom, engineMat);
  engineRight.position.set(6.5, 11.5, -10);
  trim.add(engineRight);

  const glassGeom = H.extrudeXY([[-5, 11], [5, 11], [3.5, 17], [-3.5, 17]], 14, { bevelSize: 0.3 });
  const glassMesh = new THREE.Mesh(glassGeom, glassMat);
  glassMesh.position.set(0, 2, 0);
  glass.add(glassMesh);

  const wingBladeGeom = H.extrudeZY([[26, 15], [35, 17], [35, 15], [26, 13]], 28, { bevelSize: 0.2 });
  const wingBlade = new THREE.Mesh(wingBladeGeom, bodyMat);
  trim.add(wingBlade);

  const endplateGeom = H.extrudeXY([[-1.5, 11], [1.5, 11], [1.5, 19], [-1.5, 19]], 8, { bevelSize: 0.2 });
  const epLeft = new THREE.Mesh(endplateGeom, bodyMat);
  epLeft.position.set(-14, 4, 31);
  trim.add(epLeft);

  const epRight = new THREE.Mesh(endplateGeom, bodyMat);
  epRight.position.set(14, 4, 31);
  trim.add(epRight);

  const chassisGeom = H.extrudeXY([[-13, 0], [13, 0], [13, 3], [-13, 3]], 72, { bevelSize: 0.2 });
  const chassisMesh = new THREE.Mesh(chassisGeom, chassisMat);
  chassis.add(chassisMesh);

  const wheelRadius = 5.5;
  const wheelWidth = 4.5;
  H.addWheel(wheels, { x: -15.25, y: wheelRadius, z: -21.5, radius: wheelRadius, width: wheelWidth, spokeCount: 5, rimColor: 0xcccccc, rimMetalness: 0.8, rimRoughness: 0.2 });
  H.addWheel(wheels, { x:  15.25, y: wheelRadius, z: -21.5, radius: wheelRadius, width: wheelWidth, spokeCount: 5, rimColor: 0xcccccc, rimMetalness: 0.8, rimRoughness: 0.2 });
  H.addWheel(wheels, { x: -15.25, y: wheelRadius, z:  21.5, radius: wheelRadius, width: wheelWidth, spokeCount: 5, rimColor: 0xcccccc, rimMetalness: 0.8, rimRoughness: 0.2 });
  H.addWheel(wheels, { x:  15.25, y: wheelRadius, z:  21.5, radius: wheelRadius, width: wheelWidth, spokeCount: 5, rimColor: 0xcccccc, rimMetalness: 0.8, rimRoughness: 0.2 });

  return H.finalizeCar({ body, glass, wheels, chassis, trim });
}
