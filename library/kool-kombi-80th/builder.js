function buildCar(THREE, H) {
  const bodyTex = H.makeColorTexture(1024, (ctx, w, h) => {
    ctx.fillStyle = '#d21b1b';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(768, 174);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 160px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('80', -120, 0);
    ctx.beginPath();
    ctx.arc(120, 0, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d21b1b';
    ctx.beginPath();
    for(let i=0; i<16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      const r1 = i % 2 === 0 ? 90 : 75;
      const px = 120 + Math.cos(angle) * r1;
      const py = Math.sin(angle) * r1;
      if(i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('MATTEL', 120, 0);
    ctx.restore();
    ctx.save();
    ctx.translate(768, 511);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 160px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('80', -120, 0);
    ctx.beginPath();
    ctx.arc(120, 0, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d21b1b';
    ctx.beginPath();
    for(let i=0; i<16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      const r1 = i % 2 === 0 ? 90 : 75;
      const px = 120 + Math.cos(angle) * r1;
      const py = Math.sin(angle) * r1;
      if(i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('MATTEL', 120, 0);
    ctx.restore();
  });
  const bodyMat = new THREE.MeshStandardMaterial({ map: bodyTex, roughness: 0.25, metalness: 0.6 });
  const whiteRoofMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.1 });
  const bodyStations = [
    { z: -26, halfWidthBottom: 8, halfWidthBelt: 9, halfWidthTop: 8, yBottom: 0, yBelt: 12, yTop: 22, crown: 0 },
    { z: -22, halfWidthBottom: 11, halfWidthBelt: 12, halfWidthTop: 11, yBottom: 0, yBelt: 12, yTop: 23, crown: 0.2 },
    { z: -15, halfWidthBottom: 12, halfWidthBelt: 13, halfWidthTop: 12, yBottom: 0, yBelt: 12, yTop: 24, crown: 0.4 },
    { z: 0,   halfWidthBottom: 12, halfWidthBelt: 13, halfWidthTop: 12, yBottom: 0, yBelt: 12, yTop: 24, crown: 0.4 },
    { z: 15,  halfWidthBottom: 12, halfWidthBelt: 13, halfWidthTop: 12, yBottom: 0, yBelt: 12, yTop: 24, crown: 0.4 },
    { z: 24,  halfWidthBottom: 12, halfWidthBelt: 12, halfWidthTop: 11, yBottom: 0, yBelt: 12, yTop: 23, crown: 0.2 },
    { z: 26,  halfWidthBottom: 10, halfWidthBelt: 10, halfWidthTop: 9,  yBottom: 0, yBelt: 12, yTop: 21, crown: 0 }
  ];
  const bodyGeom = H.sculptLoft(bodyStations, { subdivisions: 48, radialSegments: 24, creased: false, wheelArches: [{ z: -15, radius: 5.5, yCenter: 4.5 }, { z: 15, radius: 5.5, yCenter: 4.5 }], offsetX: 0 });
  H.applyBoxUVs(bodyGeom);
  const bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  const bodyGroup = new THREE.Group();
  bodyGroup.add(bodyMesh);
  const roofGeom = new THREE.BoxGeometry(24, 2, 50);
  const roofMesh = new THREE.Mesh(roofGeom, whiteRoofMat);
  roofMesh.position.set(0, 24.5, 0);
  bodyGroup.add(roofMesh);
  const body = bodyGroup;
  const glassGroup = new THREE.Group();
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x112233, transparent: true, opacity: 0.85, roughness: 0.1, metalness: 0.9, transmission: 0.6 });
  const fWindshield = H.extrudeXY([[-10, 13], [-1, 13], [-1, 21], [-10, 21]], 0.6);
  const fW1 = new THREE.Mesh(fWindshield, glassMat);
  fW1.position.set(0, 0, -26.2);
  glassGroup.add(fW1);
  const fW2 = new THREE.Mesh(fWindshield, glassMat);
  fW2.scale.set(-1, 1, 1);
  fW2.position.set(0, 0, -26.2);
  glassGroup.add(fW2);
  const sideWindowGeom = H.extrudeZY([[-18, 14], [-6, 14], [-6, 20], [-18, 20]], 0.6);
  const sWinR = new THREE.Mesh(sideWindowGeom, glassMat);
  sWinR.position.set(12.4, 0, 0);
  glassGroup.add(sWinR);
  const sWinL = new THREE.Mesh(sideWindowGeom, glassMat);
  sWinL.scale.set(-1, 1, 1);
  sWinL.position.set(-12.4, 0, 0);
  glassGroup.add(sWinL);
  const glass = glassGroup;
  const wheelsGroup = new THREE.Group();
  H.addWheel(wheelsGroup, { x: -12.5, y: 5.5, z: -15, radius: 5.2, width: 4.5, spokeCount: 16, rimColor: 0xffffff, rimMetalness: 0.8, rimRoughness: 0.2, rimLipColor: 0xcccccc });
  H.addWheel(wheelsGroup, { x: 12.5, y: 5.5, z: -15, radius: 5.2, width: 4.5, spokeCount: 16, rimColor: 0xffffff, rimMetalness: 0.8, rimRoughness: 0.2, rimLipColor: 0xcccccc });
  H.addWheel(wheelsGroup, { x: -12.5, y: 5.5, z: 15, radius: 5.2, width: 4.5, spokeCount: 16, rimColor: 0xffffff, rimMetalness: 0.8, rimRoughness: 0.2, rimLipColor: 0xcccccc });
  H.addWheel(wheelsGroup, { x: 12.5, y: 5.5, z: 15, radius: 5.2, width: 4.5, spokeCount: 16, rimColor: 0xffffff, rimMetalness: 0.8, rimRoughness: 0.2, rimLipColor: 0xcccccc });
  const wheels = wheelsGroup;
  const chassisGroup = new THREE.Group();
  const chassisMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.8, metalness: 0.2 });
  const chassisGeom = new THREE.BoxGeometry(22, 1.5, 50);
  const chassisMesh = new THREE.Mesh(chassisGeom, chassisMat);
  chassisMesh.position.set(0, 1.2, 0);
  chassisGroup.add(chassisMesh);
  const chassis = chassisGroup;
  const trimGroup = new THREE.Group();
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.95, roughness: 0.1 });
  const bumperCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(-11, 2, -26.5), new THREE.Vector3(0, 2.2, -27.2), new THREE.Vector3(11, 2, -26.5)]);
  const bumperMesh = new THREE.Mesh(new THREE.TubeGeometry(bumperCurve, 16, 0.6, 8, false), chromeMat);
  trimGroup.add(bumperMesh);
  const hlGeom = new THREE.CylinderGeometry(1.2, 1.2, 0.6, 16);
  hlGeom.rotateX(Math.PI / 2);
  const hl1 = new THREE.Mesh(hlGeom, chromeMat);
  hl1.position.set(-8, 5, -26.2);
  trimGroup.add(hl1);
  const hl2 = new THREE.Mesh(hlGeom, chromeMat);
  hl2.position.set(8, 5, -26.2);
  trimGroup.add(hl2);
  const logoGeom = new THREE.CylinderGeometry(1.8, 1.8, 0.4, 24);
  logoGeom.rotateX(Math.PI / 2);
  const vwLogo = new THREE.Mesh(logoGeom, chromeMat);
  vwLogo.position.set(0, 8, -26.4);
  trimGroup.add(vwLogo);
  const wingBlade = H.extrudeZY([[24, 23], [32, 25], [31, 26.5], [23, 24.5]], 24);
  const wingMesh = new THREE.Mesh(wingBlade, bodyMat);
  trimGroup.add(wingMesh);
  const trim = trimGroup;
  const engineGroup = new THREE.Group();
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.7 });
  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(16, 10, 8), blackMat);
  engineBlock.position.set(0, 8, 22);
  engineGroup.add(engineBlock);
  const exCurve1 = new THREE.CatmullRomCurve3([new THREE.Vector3(-3, 6, 26), new THREE.Vector3(-3, 11, 28), new THREE.Vector3(-3, 14, 27)]);
  const exMesh1 = new THREE.Mesh(new THREE.TubeGeometry(exCurve1, 16, 0.6, 8, false), chromeMat);
  engineGroup.add(exMesh1);
  const exCurve2 = new THREE.CatmullRomCurve3([new THREE.Vector3(3, 6, 26), new THREE.Vector3(3, 11, 28), new THREE.Vector3(3, 14, 27)]);
  const exMesh2 = new THREE.Mesh(new THREE.TubeGeometry(exCurve2, 16, 0.6, 8, false), chromeMat);
  engineGroup.add(exMesh2);
  const wbCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(-6, 3, 26), new THREE.Vector3(-6, 2, 32), new THREE.Vector3(6, 2, 32), new THREE.Vector3(6, 3, 26)]);
  const wbMesh = new THREE.Mesh(new THREE.TubeGeometry(wbCurve, 16, 0.4, 8, false), chromeMat);
  engineGroup.add(wbMesh);
  const engine = engineGroup;
  const sunroofGroup = new THREE.Group();
  for(let i = -2; i <= 2; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(22, 0.4, 3.5), blackMat);
    rib.position.set(0, 25.6, i * 4.5);
    sunroofGroup.add(rib);
  }
  const sunroof = sunroofGroup;
  return H.finalizeCar({ body, glass, wheels, chassis, trim, engine, sunroof });
}
