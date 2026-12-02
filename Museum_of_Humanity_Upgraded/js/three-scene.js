/* ============================================================
   3D VIRTUAL ROOM ENGINE - DETAILED MUSEUM
   ============================================================ */

let scene, camera, renderer, raycaster;
let moveForward = false, moveBackward = false, moveLeft = false, moveRight = false;
let isDragging = false;
let previousMousePosition = { x: 0, y: 0 };
let clock = new THREE.Clock();
let interactiveMeshes = []; 
let currentRoomData = null;
let animationFrameId = null;
let rotatingSculpture = null;

let isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
let touchStartX = 0, touchStartY = 0;

const velocity = new THREE.Vector3();
const direction = new THREE.Vector3();
const speed = 15.0; 
const FIXED_EYE_HEIGHT = 1.7; 

window.open3DRoom = function(id) {
  const roomModal = document.getElementById("roomModal");
  if (roomModal) {
    roomModal.classList.remove("open");
    roomModal.setAttribute("aria-hidden", "true");
  }
  
  currentRoomData = window.rooms.find(r => r.id === id);
  if (!currentRoomData) return;
  
  const vModal = document.getElementById("virtualRoomModal");
  const transition = document.getElementById("vTransition");
  
  if (window.isVirtualRoomOpen) {
    transition.classList.add("active");
    setTimeout(() => {
      init3D();
      setTimeout(() => transition.classList.remove("active"), 100);
    }, 600);
  } else {
    vModal.classList.add("open");
    vModal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    window.isVirtualRoomOpen = true;
    init3D();
  }
};

window.closeVirtualRoom = function() {
  document.getElementById("virtualRoomModal").classList.remove("open");
  document.getElementById("virtualRoomModal").setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
  window.isVirtualRoomOpen = false;
  
  if (animationFrameId) cancelAnimationFrame(animationFrameId);
  if (renderer) {
    renderer.dispose();
    renderer.domElement.remove();
  }
  if (scene) {
    scene.traverse(object => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) {
        if (Array.isArray(object.material)) object.material.forEach(m => m.dispose());
        else object.material.dispose();
      }
    });
  }
  
  moveForward = false; moveBackward = false; moveLeft = false; moveRight = false;
  interactiveMeshes = [];
};

function createRedMarker() {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(64, 64, 60, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e53935'; ctx.beginPath(); ctx.arc(64, 64, 44, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(64, 64, 14, 0, Math.PI * 2); ctx.fill();
  
  const texture = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: texture, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.2, 1.2, 1);
  return sprite;
}

function loadTextureSafe(url) {
  const tex = new THREE.Texture();
  const loader = new THREE.ImageLoader();
  loader.crossOrigin = 'anonymous';

  loader.load(
    url,
    function(image) { tex.image = image; tex.needsUpdate = true; },
    undefined,
    function(err) {
      const proxyUrl = `https://images.weserv.nl/?url=${encodeURIComponent(url)}`;
      loader.load(proxyUrl, function(proxyImage) { tex.image = proxyImage; tex.needsUpdate = true; });
    }
  );
  return tex;
}

function createPlaqueTexture(title) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(1, 'rgba(220,220,220,0.8)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 512, 128);
  
  ctx.strokeStyle = '#888888'; ctx.lineWidth = 8; ctx.strokeRect(4, 4, 504, 120);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.strokeRect(10, 10, 492, 108);
  
  ctx.fillStyle = '#111111'; 
  ctx.font = 'bold 32px "DM Sans", sans-serif'; 
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  
  if(title.length > 25) {
    const split = title.split(' ');
    const mid = Math.ceil(split.length / 2);
    ctx.fillText(split.slice(0, mid).join(' '), 256, 45);
    ctx.fillText(split.slice(mid).join(' '), 256, 85);
  } else {
    ctx.fillText(title, 256, 64);
  }

  return new THREE.CanvasTexture(canvas);
}

function init3D() {
  const container = document.getElementById('v-canvas-container');
  container.innerHTML = '';

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x111111); 
  scene.fog = new THREE.FogExp2(0x111111, 0.015); 

  camera = new THREE.PerspectiveCamera(65, container.clientWidth / container.clientHeight, 0.1, 1000);
  camera.position.set(0, FIXED_EYE_HEIGHT, 15); 
  camera.rotation.order = 'YXZ';

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 0.5));
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
  scene.add(hemiLight);

  const spotLight = new THREE.SpotLight(0xfffaed, 1.0);
  spotLight.position.set(0, 12, 0);
  spotLight.angle = Math.PI / 2;
  spotLight.penumbra = 0.5;
  spotLight.castShadow = true;
  scene.add(spotLight);

  buildRoom3D();
  raycaster = new THREE.Raycaster();
  setup3DControls(container);
  
  clock = new THREE.Clock();
  animate3D();
}

function createRoomTitleTexture(title, roomNum) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 1024, 256); 
  
  ctx.fillStyle = '#2a2a2a'; 
  ctx.font = 'bold 30px "DM Sans", sans-serif'; 
  ctx.textAlign = 'center';
  ctx.fillText(`ROOM 0${roomNum}`, 512, 80);

  ctx.fillStyle = '#000000'; 
  ctx.font = '600 60px "Cormorant Garamond", serif'; 
  ctx.fillText(title, 512, 160);

  return new THREE.CanvasTexture(canvas);
}

function buildRoom3D() {
  interactiveMeshes = [];
  
  // --- 1. Wooden Floor ---
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 512; floorCanvas.height = 512;
  const fCtx = floorCanvas.getContext('2d');
  fCtx.fillStyle = '#5c3a21'; fCtx.fillRect(0, 0, 512, 512);
  fCtx.strokeStyle = '#3a2210'; fCtx.lineWidth = 4;
  for(let i=0; i<512; i+=64) { fCtx.beginPath(); fCtx.moveTo(0, i); fCtx.lineTo(512, i); fCtx.stroke(); }
  
  const floorTexture = new THREE.CanvasTexture(floorCanvas);
  floorTexture.wrapS = THREE.RepeatWrapping; floorTexture.wrapT = THREE.RepeatWrapping; floorTexture.repeat.set(8, 8);
  
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ map: floorTexture, roughness: 0.4, metalness: 0.1 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  // --- 2. Walls with Baseboards & Trims ---
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 0.8 });
  const baseboardMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xb8860b, metalness: 0.5, roughness: 0.5 });
  
  const wallGeo = new THREE.PlaneGeometry(40, 12);
  const baseboardGeo = new THREE.BoxGeometry(40, 0.5, 0.1);
  const trimGeo = new THREE.BoxGeometry(40, 0.1, 0.1);

  // Back Wall
  const backWall = new THREE.Mesh(wallGeo, wallMat); backWall.position.set(0, 6, -20); scene.add(backWall);
  const backBase = new THREE.Mesh(baseboardGeo, baseboardMat); backBase.position.set(0, 0.25, -19.95); scene.add(backBase);
  const backTrim = new THREE.Mesh(trimGeo, trimMat); backTrim.position.set(0, 3, -19.95); scene.add(backTrim);
  
  // Left Wall
  const leftWall = new THREE.Mesh(wallGeo, wallMat); leftWall.position.set(-20, 6, 0); leftWall.rotation.y = Math.PI / 2; scene.add(leftWall);
  const leftBase = new THREE.Mesh(baseboardGeo, baseboardMat); leftBase.position.set(-19.95, 0.25, 0); leftBase.rotation.y = Math.PI / 2; scene.add(leftBase);
  const leftTrim = new THREE.Mesh(trimGeo, trimMat); leftTrim.position.set(-19.95, 3, 0); leftTrim.rotation.y = Math.PI / 2; scene.add(leftTrim);
  
  // Right Wall
  const rightWall = new THREE.Mesh(wallGeo, wallMat); rightWall.position.set(20, 6, 0); rightWall.rotation.y = -Math.PI / 2; scene.add(rightWall);
  const rightBase = new THREE.Mesh(baseboardGeo, baseboardMat); rightBase.position.set(19.95, 0.25, 0); rightBase.rotation.y = -Math.PI / 2; scene.add(rightBase);
  const rightTrim = new THREE.Mesh(trimGeo, trimMat); rightTrim.position.set(19.95, 3, 0); rightTrim.rotation.y = -Math.PI / 2; scene.add(rightTrim);

  // --- 3. Ceiling with Light Panels ---
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 1 });
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), ceilingMat);
  ceiling.rotation.x = Math.PI / 2; ceiling.position.y = 12; scene.add(ceiling);

  const lightPanelMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for(let i=-15; i<=15; i+=10) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(2, 8), lightPanelMat);
    panel.rotation.x = Math.PI / 2; panel.position.set(i, 11.9, 0); scene.add(panel);
  }

  // --- 4. Architectural Columns ---
  const colGeo = new THREE.CylinderGeometry(1.2, 1.2, 12, 32);
  const colMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.9 });
  const colBaseMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 });

  [-18, 18].forEach(x => {
    [-18, 18].forEach(z => {
      const col = new THREE.Mesh(colGeo, colMat);
      col.position.set(x, 6, z); col.castShadow = true; scene.add(col);
      const cBase = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.5, 2.8), colBaseMat);
      cBase.position.set(x, 0.25, z); scene.add(cBase);
    });
  });

  // --- 5. Room Title Text ---
  const titleTexture = createRoomTitleTexture(currentRoomData.title, currentRoomData.id);
  const titleGeo = new THREE.PlaneGeometry(20, 5);
  const titleMat = new THREE.MeshBasicMaterial({ map: titleTexture, transparent: true });
  const titleMesh = new THREE.Mesh(titleGeo, titleMat);
  titleMesh.position.set(0, 10, -19.5); scene.add(titleMesh);

  // --- 6. Center Sculpture ---
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 2, 32), new THREE.MeshStandardMaterial({ color: 0x222222 }));
  pedestal.position.set(0, 1, 0); pedestal.castShadow = true; scene.add(pedestal);
  rotatingSculpture = new THREE.Mesh(new THREE.TorusKnotGeometry(0.8, 0.25, 100, 16), new THREE.MeshStandardMaterial({ color: 0xd8ad66, metalness: 0.9, roughness: 0.1 }));
  rotatingSculpture.position.set(0, 3.5, 0); rotatingSculpture.castShadow = true; scene.add(rotatingSculpture);

  // --- 7. Paintings with Glass Plaques ---
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xb8860b, metalness: 0.6, roughness: 0.4 });
  const plaqueGeo = new THREE.BoxGeometry(2.5, 0.8, 0.05); 

  const ex1 = currentRoomData.exhibits[0];
  if(ex1) {
    const frame1 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.8, 4.8), frameMat);
    frame1.position.set(-19.8, 6, -5); frame1.castShadow = true; scene.add(frame1);
    const paint1 = new THREE.Mesh(new THREE.PlaneGeometry(4, 6), new THREE.MeshBasicMaterial({ map: loadTextureSafe(ex1[2]) }));
    paint1.position.set(-19.6, 6, -5); paint1.rotation.y = Math.PI / 2;
    paint1.userData = { isPainting: true, title: ex1[0], desc: ex1[1], img: ex1[2] };
    scene.add(paint1); interactiveMeshes.push(paint1);
    
    const plaque1 = new THREE.Mesh(plaqueGeo, new THREE.MeshBasicMaterial({ map: createPlaqueTexture(ex1[0]), transparent: true }));
    plaque1.position.set(-19.6, 2.2, -5); plaque1.rotation.y = Math.PI / 2; scene.add(plaque1);

    const m1 = createRedMarker(); 
    m1.position.set(-19.5, 1.2, -5); 
    m1.userData = paint1.userData; 
    scene.add(m1); interactiveMeshes.push(m1);
  }

  const ex2 = currentRoomData.exhibits[1];
  if(ex2) {
    const frame2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.8, 4.8), frameMat);
    frame2.position.set(19.8, 6, -5); frame2.castShadow = true; scene.add(frame2);
    const paint2 = new THREE.Mesh(new THREE.PlaneGeometry(4, 6), new THREE.MeshBasicMaterial({ map: loadTextureSafe(ex2[2]) }));
    paint2.position.set(19.6, 6, -5); paint2.rotation.y = -Math.PI / 2;
    paint2.userData = { isPainting: true, title: ex2[0], desc: ex2[1], img: ex2[2] };
    scene.add(paint2); interactiveMeshes.push(paint2);

    const plaque2 = new THREE.Mesh(plaqueGeo, new THREE.MeshBasicMaterial({ map: createPlaqueTexture(ex2[0]), transparent: true }));
    plaque2.position.set(19.6, 2.2, -5); plaque2.rotation.y = -Math.PI / 2; scene.add(plaque2);

    const m2 = createRedMarker(); 
    m2.position.set(19.5, 1.2, -5); 
    m2.userData = paint2.userData;
    scene.add(m2); interactiveMeshes.push(m2);
  }

  const ex3 = currentRoomData.exhibits[2];
  if(ex3) {
    const frame3 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.8, 4.8), frameMat);
    frame3.position.set(19.8, 6, 5); frame3.castShadow = true; scene.add(frame3);
    const paint3 = new THREE.Mesh(new THREE.PlaneGeometry(4, 6), new THREE.MeshBasicMaterial({ map: loadTextureSafe(ex3[2]) }));
    paint3.position.set(19.6, 6, 5); paint3.rotation.y = -Math.PI / 2;
    paint3.userData = { isPainting: true, title: ex3[0], desc: ex3[1], img: ex3[2] };
    scene.add(paint3); interactiveMeshes.push(paint3);

    const plaque3 = new THREE.Mesh(plaqueGeo, new THREE.MeshBasicMaterial({ map: createPlaqueTexture(ex3[0]), transparent: true }));
    plaque3.position.set(19.6, 2.2, 5); plaque3.rotation.y = -Math.PI / 2; scene.add(plaque3);

    const m3 = createRedMarker(); 
    m3.position.set(19.5, 1.2, 5); 
    m3.userData = paint3.userData;
    scene.add(m3); interactiveMeshes.push(m3);
  }

  // --- 8. TV Screen ---
  if (currentRoomData.videoId) {
    const tvFrame = new THREE.Mesh(new THREE.BoxGeometry(8.4, 5.2, 0.3), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    tvFrame.position.set(0, 5, -19.8); scene.add(tvFrame);
    const tvScreen = new THREE.Mesh(new THREE.PlaneGeometry(8, 4.8), new THREE.MeshBasicMaterial({ map: loadTextureSafe(`https://img.youtube.com/vi/${currentRoomData.videoId}/hqdefault.jpg`) }));
    tvScreen.position.set(0, 5, -19.6);
    tvScreen.userData = { isTV: true, videoId: currentRoomData.videoId, title: currentRoomData.videoTitle };
    scene.add(tvScreen); interactiveMeshes.push(tvScreen);
    
    const tvPlaque = new THREE.Mesh(plaqueGeo, new THREE.MeshBasicMaterial({ map: createPlaqueTexture("WATCH VIDEO"), transparent: true }));
    tvPlaque.position.set(0, 1.8, -19.6); scene.add(tvPlaque);

    const mTV = createRedMarker(); 
    mTV.position.set(0, 0.8, -19.5); 
    mTV.userData = tvScreen.userData;
    scene.add(mTV); interactiveMeshes.push(mTV);
  }

  // --- 9. Door ---
  if (currentRoomData.id < 5) {
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.8 });
    const doorTrimMat = new THREE.MeshStandardMaterial({ color: 0xb8860b, metalness: 0.6 });
    
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.2, 8, 4), doorMat);
    door.position.set(-19.8, 4, 10); scene.add(door);

    const doorFrameTop = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 4.4), doorTrimMat);
    doorFrameTop.position.set(-19.8, 8, 10); scene.add(doorFrameTop);
    
    const doorHitbox = new THREE.Mesh(new THREE.PlaneGeometry(4, 8), new THREE.MeshBasicMaterial({ visible: false }));
    doorHitbox.position.set(-19.6, 4, 10); doorHitbox.rotation.y = Math.PI / 2;
    doorHitbox.userData = { isDoor: true, nextRoomId: currentRoomData.id + 1 };
    scene.add(doorHitbox); interactiveMeshes.push(doorHitbox);

    const doorPlaque = new THREE.Mesh(plaqueGeo, new THREE.MeshBasicMaterial({ map: createPlaqueTexture("NEXT ROOM →"), transparent: true }));
    doorPlaque.position.set(-19.6, 1.8, 10); doorPlaque.rotation.y = Math.PI / 2; scene.add(doorPlaque);

    const doorSprite = createRedMarker();
    doorSprite.position.set(-19.5, 0.8, 10);
    doorSprite.userData = doorHitbox.userData;
    scene.add(doorSprite); interactiveMeshes.push(doorSprite);
  }
}

function setup3DControls(container) {
  const canvas = renderer.domElement;

  // Click & Drag Mouse Controls
  canvas.addEventListener('mousedown', (e) => {
    isDragging = true;
    previousMousePosition = { x: e.offsetX, y: e.offsetY };
  });

  canvas.addEventListener('mousemove', (e) => {
    if (isDragging) {
      const deltaMove = {
        x: e.offsetX - previousMousePosition.x,
        y: e.offsetY - previousMousePosition.y
      };

      camera.rotation.y -= deltaMove.x * 0.005;
      camera.rotation.x -= deltaMove.y * 0.005;
      camera.rotation.x = Math.max(-Math.PI/2 + 0.1, Math.min(Math.PI/2 - 0.1, camera.rotation.x));

      previousMousePosition = { x: e.offsetX, y: e.offsetY };
    }
  });

  window.addEventListener('mouseup', () => { isDragging = false; });

  // Click Interaction
  canvas.addEventListener('click', () => {
    checkInteraction3D();
  });

  // Keyboard Controls
  document.addEventListener('keydown', (e) => {
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': moveForward = true; break;
      case 'KeyS': case 'ArrowDown': moveBackward = true; break;
      case 'KeyA': case 'ArrowLeft': moveLeft = true; break;
      case 'KeyD': case 'ArrowRight': moveRight = true; break;
    }
  });

  document.addEventListener('keyup', (e) => {
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': moveForward = false; break;
      case 'KeyS': case 'ArrowDown': moveBackward = false; break;
      case 'KeyA': case 'ArrowLeft': moveLeft = false; break;
      case 'KeyD': case 'ArrowRight': moveRight = false; break;
    }
  });

  // Mobile Touch Controls
  canvas.addEventListener('touchstart', (e) => {
    touchStartX = e.changedTouches[0].screenX;
    touchStartY = e.changedTouches[0].screenY;
    isDragging = true;
  }, {passive: true});

  canvas.addEventListener('touchmove', (e) => {
    if (!isDragging) return;
    const currentX = e.changedTouches[0].screenX;
    const currentY = e.changedTouches[0].screenY;
    
    const dx = currentX - touchStartX;
    const dy = currentY - touchStartY;
    
    camera.rotation.y -= dx * 0.005;
    camera.rotation.x -= dy * 0.005;
    camera.rotation.x = Math.max(-Math.PI/2 + 0.1, Math.min(Math.PI/2 - 0.1, camera.rotation.x));
    
    touchStartX = currentX;
    touchStartY = currentY;
  }, {passive: true});

  canvas.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].screenX - touchStartX;
    const dy = e.changedTouches[0].screenY - touchStartY;
    isDragging = false;
    
    // If it was a tap, trigger interaction
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      checkInteraction3D();
    }
  }, {passive: true});

  // Mobile D-Pad
  const dpadBtns = document.querySelectorAll('.dpad-btn');
  dpadBtns.forEach(btn => {
    btn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const dir = btn.dataset.dir;
      if(dir === 'forward') moveForward = true;
      if(dir === 'backward') moveBackward = true;
      if(dir === 'left') moveLeft = true;
      if(dir === 'right') moveRight = true;
    }, {passive: false});
    
    btn.addEventListener('touchend', (e) => {
      e.preventDefault();
      const dir = btn.dataset.dir;
      if(dir === 'forward') moveForward = false;
      if(dir === 'backward') moveBackward = false;
      if(dir === 'left') moveLeft = false;
      if(dir === 'right') moveRight = false;
    }, {passive: false});
  });

  window.addEventListener('resize', () => {
    if (!window.isVirtualRoomOpen) return;
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  });
}

function checkInteraction3D() {
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const intersects = raycaster.intersectObjects(interactiveMeshes);

  if (intersects.length > 0) {
    const clicked = intersects[0].object;
    
    if (clicked.userData.isPainting) {
      window.showArtFocus(clicked.userData);
    } 
    else if (clicked.userData.isTV) {
      window.playRoomVideoById(clicked.userData.videoId, clicked.userData.title);
    }
    else if (clicked.userData.isDoor) {
      window.openNextRoomPrompt(clicked.userData.nextRoomId);
    }
  }
}

function animate3D() {
  animationFrameId = requestAnimationFrame(animate3D);
  const delta = clock.getDelta();

  if (rotatingSculpture) {
    rotatingSculpture.rotation.y += 0.5 * delta;
    rotatingSculpture.rotation.x += 0.2 * delta;
  }

  // Movement physics
  direction.z = Number(moveForward) - Number(moveBackward);
  direction.x = Number(moveLeft) - Number(moveRight);
  direction.normalize();

  if (direction.z !== 0 || direction.x !== 0) {
    velocity.z -= direction.z * speed * delta;
    velocity.x -= direction.x * speed * delta;
  } else {
    velocity.z -= velocity.z * 10.0 * delta;
    velocity.x -= velocity.x * 10.0 * delta;
  }

  camera.translateX(velocity.x * delta);
  camera.translateZ(velocity.z * delta);

  // Lock vertical height and boundaries
  camera.position.y = FIXED_EYE_HEIGHT;
  camera.position.x = Math.max(-18, Math.min(18, camera.position.x));
  camera.position.z = Math.max(-18, Math.min(18, camera.position.z));

  // Crosshair activation
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const intersects = raycaster.intersectObjects(interactiveMeshes);
  const crosshair = document.getElementById('vCrosshair');
  
  if (intersects.length > 0 && intersects[0].distance < 15) {
    crosshair.classList.add('active');
  } else {
    crosshair.classList.remove('active');
  }

  renderer.render(scene, camera);
}
