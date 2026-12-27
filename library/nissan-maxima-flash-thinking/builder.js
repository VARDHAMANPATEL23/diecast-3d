function buildCar(THREE, H) {
  const body = new THREE.Group();
  const glass = new THREE.Group();
  const wheels = new THREE.Group();
  const chassis = new THREE.Group();
  const trim = new THREE.Group();

  const bodyTex = H.makeColorTexture(1024, (ctx, w, h) => {
    ctx.fillStyle = '#111111';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(580, 80, 360, 48);
    ctx.fillStyle = '#ff3300';
    ctx.fillRect(580, 132, 360, 28);
    ctx.fillStyle = '#ff9900';
    ctx.fillRect(580, 164, 360, 22);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(580, 400, 360, 48);
    ctx.fillStyle = '#ff3300';
    ctx.fillRect(580, 452, 360, 28);
    ctx.fillStyle = '#ff9900';
    ctx.fillRect(580, 484, 360, 22);
  });
  const bodyMat = new THREE.MeshStandardMaterial({ map: bodyTex, roughness: 0.35, metalness: 0.25 });

  const stations = [
    { z: -36, halfWidthBottom: 11.0, halfWidthBelt: 11.0, halfWidthTop: 10.0, yBottom: 2.0, yBelt: 8.0, yTop: 13.0, crown: 0.1 },
    { z: -25, halfWidthBottom: 12.0, halfWidthBelt: 12.5, halfWidthTop: 11.0, yBottom: 1.0, yBelt: 9.0, yTop: 15.0, crown: 0.1 },
    { z: -12, halfWidthBottom: 12.5, halfWidthBelt: 12.5, halfWidthTop: 11.5, yBottom: 1.0, yBelt: 10.0, yTop: 19.0, crown: 0.2 },
    { z: 0,   halfWidthBottom: 12.5, halfWidthBelt: 12.5, halfWidthTop: 11.5, yBottom: 1.0, yBelt: 10.0, yTop: 19.5, crown: 0.2 },
    { z: 12,  halfWidthBottom: 12.5, halfWidthBelt: 12.5, halfWidthTop: 11.5, yBottom: 1.0, yBelt: 10.0, yTop: 19.0, crown: 0.2 },
    { z: 24,  halfWidthBottom: 12.5, halfWidthBelt: 12.5, halfWidthTop: 11.0, yBottom: 1.0, yBelt: 10.0, yTop: 17.0, crown: 0.1 },
    { z: 36,  halfWidthBottom: 11.5, halfWidthBelt: 11.5, halfWidthTop: 10.0, yBottom: 2.0, yBelt: 9.0, yTop: 15.0, crown: 0.1 }
  ];
  const bodyGeom = H.sculptLoft(stations, { subdivisions: 36, radialSegments: 18, creased: true });
  H.applyBoxUVs(bodyGeom);
  const bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);
  body.add(bodyMesh);

  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.85, roughness: 0.15 });
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8, metalness: 0.05 });

  const bumperGeom = new THREE.BoxGeometry(23.0, 3.2, 4.0);
  const bumper = new THREE.Mesh(bumperGeom, chromeMat);
  bumper.position.set(0, 5.0, -36.5);
  trim.add(bumper);

  const splitterGeom = new THREE.BoxGeometry(25.5, 0.8, 10.0);
  const splitter = new THREE.Mesh(splitterGeom, blackMat);
  splitter.position.set(0, 1.6, -39.0);
  trim.add(splitter);

  const wingGeom = H.extrudeZY([[-2, 17], [5, 19.5], [4, 20.5], [-3, 18]], 23.0);
  const wing = new THREE.Mesh(wingGeom, blackMat);
  wing.position.set(0, 0, -2);
  trim.add(wing);

  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x112233, transparent: true, opacity: 0.85, roughness: 0.1, metalness: 0.9, transmission: 0.5 });
  const wsGeom = H.extrudeXY([[-11.0, 10.2], [11.0, 10.2], [10.5, 18.8], [-10.5, 18.8]], 0.8);
  const ws = new THREE.Mesh(wsGeom, glassMat);
  ws.rotation.x = -0.38;
  ws.position.set(0, 11.5, -9.5);
  glass.add(ws);

  const sideGlassL = H.extrudeZY([[-10, 10.5], [10, 10.5], [10, 18.2], [-10, 16.5]], 0.8);
  const sgL = new THREE.Mesh(sideGlassL, glassMat);
  sgL.position.set(11.8, 1.5, 0);
  glass.add(sgL);

  const sideGlassR = H.extrudeZY([[-10, 10.5], [10, 10.5], [10, 18.2], [-10, 16.5]], 0.8);
  const sgR = new THREE.Mesh(sideGlassR, glassMat);
  sgR.position.set(-11.0, 1.5, 0);
  glass.add(sgR);

  const wheelOpts = { radius: 5.2, width: 4.2, spokeCount: 3, rimColor: 0xffffff, rimMetalness: 0.1, rimRoughness: 0.2, rimLipColor: 0xffffff };
  H.addWheel(wheels, Object.assign({ x: -13.5, y: 5.2, z: -20.5 }, wheelOpts));
  H.addWheel(wheels, Object.assign({ x: 13.5,  y: 5.2, z: -20.5 }, wheelOpts));
  H.addWheel(wheels, Object.assign({ x: -13.5, y: 5.2, z: 20.5 }, wheelOpts));
  H.addWheel(wheels, Object.assign({ x: 13.5,  y: 5.2, z: 20.5 }, wheelOpts));

  const chassisGeom = new THREE.BoxGeometry(24.0, 2.0, 72.0);
  const chassisMesh = new THREE.Mesh(chassisGeom, blackMat);
  chassisMesh.position.set(0, 1.0, 0);
  chassis.add(chassisMesh);

  return H.finalizeCar({ body, glass, wheels, chassis, trim });
}
