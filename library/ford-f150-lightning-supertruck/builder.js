function buildCar(THREE, H) {
  const bodyGroup = new THREE.Group();
  const glassGroup = new THREE.Group();
  const wheelsGroup = new THREE.Group();
  const chassisGroup = new THREE.Group();
  const trimGroup = new THREE.Group();

  const whitePaint = new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.2, metalness: 0.1 });
  const blackMatte = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8, metalness: 0.1 });
  const redAccent = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.3, metalness: 0.1 });
  const cyanAccent = new THREE.MeshStandardMaterial({ color: 0x4ea8de, roughness: 0.3, metalness: 0.1 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x1a2129, roughness: 0.1, metalness: 0.9, transparent: true, opacity: 0.85, transmission: 0.6 });

  const stations = [
    { z: -35, halfWidthBottom: 11, halfWidthBelt: 12, halfWidthTop: 10, yBottom: 1.2, yBelt: 8, yTop: 12, crown: 0.2 },
    { z: -25, halfWidthBottom: 14, halfWidthBelt: 14.5, halfWidthTop: 12, yBottom: 1.2, yBelt: 10, yTop: 16, crown: 0.3 },
    { z: -10, halfWidthBottom: 15, halfWidthBelt: 15.5, halfWidthTop: 13, yBottom: 1.2, yBelt: 12, yTop: 21, crown: 0.4 },
    { z: 5,   halfWidthBottom: 15, halfWidthBelt: 15.5, halfWidthTop: 13, yBottom: 1.2, yBelt: 12, yTop: 21, crown: 0.4 },
    { z: 15,  halfWidthBottom: 15, halfWidthBelt: 15.2, halfWidthTop: 13, yBottom: 1.2, yBelt: 11, yTop: 14, crown: 0.1 },
    { z: 30,  halfWidthBottom: 14.5, halfWidthBelt: 14.8, halfWidthTop: 13.5, yBottom: 1.2, yBelt: 10, yTop: 13.5, crown: 0.1 },
    { z: 36,  halfWidthBottom: 14, halfWidthBelt: 14.5, halfWidthTop: 13, yBottom: 1.2, yBelt: 9.5, yTop: 13, crown: 0.1 }
  ];

  const bodyGeom = H.sculptLoft(stations, { subdivisions: 48, radialSegments: 20, creased: false, wheelArches: [
    { z: -22, radius: 6.2, yCenter: 4.5 },
    { z: 22, radius: 6.2, yCenter: 4.5 }
  ]});
  H.applyBoxUVs(bodyGeom);

  const bodyTexture = H.makeColorTexture(1024, (ctx, w, h) => {
    ctx.fillStyle = '#f8f8f8';
    ctx.fillRect(0, 0, w, h);
    function drawFlank(offsetX) {
      ctx.fillStyle = '#0a2342';
      ctx.fillRect(offsetX + 100, 50, 300, 80);
      ctx.fillStyle = '#d62828';
      ctx.fillRect(offsetX + 120, 130, 260, 20);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 48px sans-serif';
      ctx.fillText('FORD', offsetX + 140, 110);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6;
      ctx.strokeRect(offsetX + 130, 160, 180, 80);
    }
    drawFlank(532);
    ctx.fillStyle = '#4ea8de';
    ctx.fillRect(150, 100, 80, 60);
    ctx.fillRect(260, 100, 80, 60);
    ctx.fillStyle = '#111111';
    ctx.fillRect(50, 420, 390, 120);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillText('Ford', 200, 490);
  });

  const bodyMat = new THREE.MeshStandardMaterial({ map: bodyTexture, roughness: 0.2, metalness: 0.1 });
  const bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);
  bodyGroup.add(bodyMesh);

  const glassGeom = H.sculptLoft([
    { z: -21, halfWidthBottom: 10, halfWidthBelt: 11, halfWidthTop: 9.5, yBottom: 8.2, yBelt: 12.2, yTop: 16.5, crown: 0.2 },
    { z: -10, halfWidthBottom: 13, halfWidthBelt: 13.5, halfWidthTop: 12, yBottom: 12.2, yBelt: 16.2, yTop: 21.2, crown: 0.3 },
    { z: 3, halfWidthBottom: 13, halfWidthBelt: 13.5, halfWidthTop: 12, yBottom: 12.2, yBelt: 16.2, yTop: 21.2, crown: 0.3 },
    { z: 13, halfWidthBottom: 12.5, halfWidthBelt: 13, halfWidthTop: 11.5, yBottom: 11.2, yBelt: 14.2, yTop: 14.5, crown: 0.1 }
  ], { subdivisions: 24, radialSegments: 16, creased: false });
  const glassMesh = new THREE.Mesh(glassGeom, glassMat);
  glassGroup.add(glassMesh);

  const wheelRadius = 5.8;
  const wheelWidth = 4.2;
  H.addWheel(wheelsGroup, { x: -16, y: wheelRadius, z: -22, radius: wheelRadius, width: wheelWidth, spokeCount: 10, rimColor: 0x111111, rimMetalness: 0.2, rimRoughness: 0.7, rimLipColor: 0xffffff });
  H.addWheel(wheelsGroup, { x: 16,  y: wheelRadius, z: -22, radius: wheelRadius, width: wheelWidth, spokeCount: 10, rimColor: 0x111111, rimMetalness: 0.2, rimRoughness: 0.7, rimLipColor: 0xffffff });
  H.addWheel(wheelsGroup, { x: -16, y: wheelRadius, z: 22,  radius: wheelRadius, width: wheelWidth, spokeCount: 10, rimColor: 0x111111, rimMetalness: 0.2, rimRoughness: 0.7, rimLipColor: 0xffffff });
  H.addWheel(wheelsGroup, { x: 16,  y: wheelRadius, z: 22,  radius: wheelRadius, width: wheelWidth, spokeCount: 10, rimColor: 0x111111, rimMetalness: 0.2, rimRoughness: 0.7, rimLipColor: 0xffffff });

  const chassisGeom = new THREE.BoxGeometry(28, 1.5, 68);
  const chassisMesh = new THREE.Mesh(chassisGeom, blackMatte);
  chassisMesh.position.set(0, 1.0, 0);
  chassisGroup.add(chassisMesh);

  const splitterGeom = new THREE.BoxGeometry(34, 1.0, 10);
  const splitterMesh = new THREE.Mesh(splitterGeom, blackMatte);
  splitterMesh.position.set(0, 1.5, -36);
  trimGroup.add(splitterMesh);

  const chinGeom = new THREE.BoxGeometry(30, 0.6, 2);
  const chinMesh = new THREE.Mesh(chinGeom, redAccent);
  chinMesh.position.set(0, 2.0, -35.5);
  trimGroup.add(chinMesh);

  const wingBladeGeom = new THREE.BoxGeometry(32, 1.2, 8);
  const wingBladeMesh = new THREE.Mesh(wingBladeGeom, whitePaint);
  wingBladeMesh.position.set(0, 23, 30);
  trimGroup.add(wingBladeMesh);

  const endplateGeom = new THREE.BoxGeometry(1.0, 7, 9);
  const endplateLeft = new THREE.Mesh(endplateGeom, blackMatte);
  endplateLeft.position.set(-16, 20.5, 30);
  trimGroup.add(endplateLeft);

  const endplateRight = new THREE.Mesh(endplateGeom, blackMatte);
  endplateRight.position.set(16, 20.5, 30);
  trimGroup.add(endplateRight);

  const strutGeom = new THREE.BoxGeometry(1.5, 6, 2);
  const strutLeft = new THREE.Mesh(strutGeom, blackMatte);
  strutLeft.position.set(-8, 17, 30);
  trimGroup.add(strutLeft);
  const strutRight = new THREE.Mesh(strutGeom, blackMatte);
  strutRight.position.set(8, 17, 30);
  trimGroup.add(strutRight);

  return H.finalizeCar({
    body: bodyGroup,
    glass: glassGroup,
    wheels: wheelsGroup,
    chassis: chassisGroup,
    trim: trimGroup
  });
}
