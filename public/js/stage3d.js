import * as THREE from '/vendor/three/three.module.js';

export const CHARACTER_STYLES = {
  orangelegend: {
    name: 'Legend Bhai',
    skin: 0xffb347,
    shirt: 0xe63946,
    pants: 0x2b4c7e,
    shoes: 0xf1faee,
    hairType: 'bald',
    accessory: 'none',
    accentColor: '#ffbe0b',
  },
  baburao: {
    name: 'Baburao Style',
    skin: 0xf1c29b,
    shirt: 0xf4f1de,
    pants: 0x3d405b,
    shoes: 0x2f2f2f,
    hairType: 'side',
    hairColor: 0xdcdde1,
    accessory: 'glasses',
    accentColor: '#ff9f1c',
  },
  chaiuncle: {
    name: 'CID Uncle',
    skin: 0xe2a878,
    shirt: 0x1d3557,
    pants: 0x1f2937,
    shoes: 0x111827,
    hairType: 'swept',
    hairColor: 0x3b2f2f,
    accessory: 'mustache',
    accentColor: '#ff6b6b',
  },
  shark: {
    name: 'Sneaker Shark',
    skin: 0x4ea8de,
    shirt: 0x2b2d42,
    pants: 0x1a1a2e,
    shoes: 0xff006e,
    hairType: 'fin',
    accessory: 'none',
    accentColor: '#00f5d4',
  },
  sigma: {
    name: 'Sigma Cat',
    skin: 0xd8e2dc,
    shirt: 0x5f0f40,
    pants: 0x22223b,
    shoes: 0xffffff,
    hairType: 'catears',
    hairColor: 0xd8e2dc,
    accessory: 'shades',
    accentColor: '#a29bfe',
  },
  ballerina: {
    name: 'Latte Diva',
    skin: 0xffe5d9,
    shirt: 0xf72585,
    pants: 0x3a0ca3,
    shoes: 0xffb703,
    hairType: 'bun',
    hairColor: 0x5c374c,
    accessory: 'crown',
    accentColor: '#fd79a8',
  },
  doge: {
    name: 'Cheems Hero',
    skin: 0xf4a261,
    shirt: 0x2a9d8f,
    pants: 0x264653,
    shoes: 0xe9c46a,
    hairType: 'dogears',
    hairColor: 0xe76f51,
    accessory: 'none',
    accentColor: '#feca57',
  },
};

export const CHARACTER_IDS = Object.keys(CHARACTER_STYLES);

const CAMERA_PRESETS = {
  preloader: {
    pos: new THREE.Vector3(-2.6, 4.1, 8.6),
    target: new THREE.Vector3(0, 1.8, 0.2),
    ambient: 0.45,
    roomDim: 0.55,
    sway: 0.85,
  },
  lobby: {
    pos: new THREE.Vector3(0.4, 2.75, 7.3),
    target: new THREE.Vector3(0, 1.35, -0.3),
    ambient: 0.72,
    roomDim: 1.0,
    sway: 0.35,
  },
  wide: {
    pos: new THREE.Vector3(0, 2.75, 7.2),
    target: new THREE.Vector3(0, 1.35, 0.1),
    ambient: 0.78,
    roomDim: 1.0,
    sway: 0.12,
  },
  reveal: {
    pos: new THREE.Vector3(0, 2.4, 6.2),
    target: new THREE.Vector3(0, 1.4, -0.2),
    ambient: 0.32,
    roomDim: 0.38,
    sway: 0.08,
  },
  perform: {
    pos: new THREE.Vector3(0, 2.1, 4.5),
    target: new THREE.Vector3(0, 1.48, 0.72),
    ambient: 0.55,
    roomDim: 0.58,
    sway: 0.08,
  },
  wheel: {
    pos: new THREE.Vector3(-1.45, 2.55, 5.95),
    target: new THREE.Vector3(0.2, 1.35, 0.2),
    ambient: 0.58,
    roomDim: 0.65,
    sway: 0.16,
  },
  verdict: {
    pos: new THREE.Vector3(0, 2.35, 6.1),
    target: new THREE.Vector3(0, 1.3, 0.2),
    ambient: 0.76,
    roomDim: 0.95,
    sway: 0.1,
  },
  podium: {
    pos: new THREE.Vector3(0.8, 2.25, 5.2),
    target: new THREE.Vector3(0, 1.35, 0.4),
    ambient: 0.85,
    roomDim: 1.0,
    sway: 0.5,
  },
};

export class Stage3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ready = false;
    this.avatars = [];
    this.projectiles = [];
    this.confetti = [];
    this.speakerCones = [];
    this.eqBars = [];
    this.stringBulbs = [];
    this.candleLight = null;
    this.cameraMode = 'lobby';
    this.focusPos = new THREE.Vector3(0, 1.38, 0.9);
    this.camCurrentPos = CAMERA_PRESETS.preloader.pos.clone();
    this.camCurrentTarget = CAMERA_PRESETS.preloader.target.clone();
    this.audioLevel = 0;
    this.peerLevels = new Map();
    this.activeTalkerId = null;
    this.clock = new THREE.Clock();

    try {
      this.init();
      this.ready = true;
    } catch (err) {
      console.warn('WebGL 3D init skipped:', err);
    }
  }

  init() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x161129);
    this.scene.fog = new THREE.Fog(0x161129, 10, 24);

    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 60);
    this.camera.position.copy(this.camCurrentPos);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Lights
    this.hemiLight = new THREE.HemisphereLight(0xffe8d6, 0x24193d, 0.78);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1db, 1.35);
    this.keyLight.position.set(3.5, 7, 5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 20;
    this.keyLight.shadow.camera.left = -6;
    this.keyLight.shadow.camera.right = 6;
    this.keyLight.shadow.camera.top = 6;
    this.keyLight.shadow.camera.bottom = -4;
    this.scene.add(this.keyLight);

    this.spotLight = new THREE.SpotLight(0xffd166, 28, 16, Math.PI / 5.5, 0.45, 1.5);
    this.spotLight.position.set(0, 6.2, 2.2);
    this.spotLight.target.position.set(0, 1.0, 1.1);
    this.scene.add(this.spotLight);
    this.scene.add(this.spotLight.target);

    this.neonPinkLight = new THREE.PointLight(0xff2e93, 4.5, 8);
    this.neonPinkLight.position.set(-4.2, 2.8, -1.6);
    this.scene.add(this.neonPinkLight);

    this.neonCyanLight = new THREE.PointLight(0x00f5d4, 3.8, 8);
    this.neonCyanLight.position.set(4.2, 2.8, -1.6);
    this.scene.add(this.neonCyanLight);

    this.buildStudioRoom();
    this.buildCenterMic();

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.animate();
  }

  resize() {
    if (!this.ready) return;
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    // Automatically widen FOV on narrow/portrait mobile screens so 3D characters & mic stay framed
    this.camera.fov = aspect < 1 ? Math.min(72, Math.max(46, 44 / Math.max(0.58, aspect))) : 45;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  makeWoodTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#6f4528';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      ctx.fillStyle = y % 128 === 0 ? '#7c4e2e' : '#653e23';
      ctx.fillRect(0, y, 512, 62);
      ctx.fillStyle = '#3b2110';
      ctx.fillRect(0, y + 62, 512, 2);
      for (let x = 0; x < 512; x += 128) {
        const off = (y / 64) % 2 === 0 ? 0 : 64;
        ctx.fillRect((x + off) % 512, y, 2, 64);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    return tex;
  }

  makeSignTexture(text, bg, fg, glow) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 160;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = glow;
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, 140);
    ctx.font = 'bold 46px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = glow;
    ctx.shadowBlur = 18;
    ctx.fillStyle = fg;
    ctx.fillText(text, 256, 82);
    return new THREE.CanvasTexture(c);
  }

  buildStudioRoom() {
    // Wood Floor
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.makeWoodTexture(),
      roughness: 0.52,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 14), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Back & Side Walls
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x2b2048, roughness: 0.85 });
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(18, 8), wallMat);
    backWall.position.set(0, 4, -3.2);
    backWall.receiveShadow = true;
    this.scene.add(backWall);

    const trimMat = new THREE.MeshStandardMaterial({ color: 0x452c1b, roughness: 0.7 });
    const baseboard = new THREE.Mesh(new THREE.BoxGeometry(18, 0.9, 0.14), trimMat);
    baseboard.position.set(0, 0.45, -3.14);
    this.scene.add(baseboard);

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(14, 8), wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-7, 4, 2);
    this.scene.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(14, 8), wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(7, 4, 2);
    this.scene.add(rightWall);

    // Center Back Wall Emblem: "MEMEBAZI 3D" + rainbow soundwaves
    const signTex = this.makeSignTexture('MEMEBAZI 3D', '#180f30', '#ffe066', '#ff2e93');
    const centerSign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 1.15),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    centerSign.position.set(0, 3.45, -3.12);
    this.scene.add(centerSign);

    // Equalizer bars behind the characters
    const eqColors = [0xff006e, 0xffbe0b, 0x00f5d4, 0x8338ec, 0x06d6a0, 0xff006e, 0xffbe0b, 0x00f5d4];
    for (let i = 0; i < eqColors.length; i++) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 1, 0.08),
        new THREE.MeshStandardMaterial({
          color: eqColors[i],
          emissive: eqColors[i],
          emissiveIntensity: 0.45,
        })
      );
      bar.position.set(-1.4 + i * 0.4, 1.5, -3.08);
      this.scene.add(bar);
      this.eqBars.push(bar);
    }

    // Magenta Oval Rugs (Left & Right)
    const rugGeo = new THREE.CylinderGeometry(1.35, 1.35, 0.03, 32);
    const rugMat = new THREE.MeshStandardMaterial({ color: 0xc91878, roughness: 0.9 });
    const leftRug = new THREE.Mesh(rugGeo, rugMat);
    leftRug.scale.set(1.25, 1, 0.8);
    leftRug.position.set(-4.0, 0.015, -0.4);
    leftRug.receiveShadow = true;
    this.scene.add(leftRug);

    const rightRug = new THREE.Mesh(rugGeo, rugMat);
    rightRug.scale.set(1.3, 1, 0.85);
    rightRug.position.set(4.1, 0.015, -0.3);
    rightRug.receiveShadow = true;
    this.scene.add(rightRug);

    // Left Floor Speaker & Right Floor Speaker
    [-2.75, 2.75].forEach((sx) => {
      const spkGroup = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.82, 1.45, 0.65),
        new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.6 })
      );
      box.position.y = 0.725;
      box.castShadow = true;
      spkGroup.add(box);

      const front = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 1.3, 0.05),
        new THREE.MeshStandardMaterial({ color: 0x161925, roughness: 0.7 })
      );
      front.position.set(0, 0.725, 0.32);
      spkGroup.add(front);

      [0.48, 1.02].forEach((cy, idx) => {
        const cone = new THREE.Mesh(
          new THREE.CylinderGeometry(idx === 0 ? 0.24 : 0.16, idx === 0 ? 0.24 : 0.16, 0.06, 24),
          new THREE.MeshStandardMaterial({
            color: 0x2ec4b6,
            emissive: 0x00bbf9,
            emissiveIntensity: 0.25,
          })
        );
        cone.rotation.x = Math.PI / 2;
        cone.position.set(0, cy, 0.35);
        spkGroup.add(cone);
        this.speakerCones.push(cone);
      });

      spkGroup.position.set(sx, 0, -2.05);
      spkGroup.rotation.y = sx < 0 ? 0.28 : -0.28;
      this.scene.add(spkGroup);
    });

    // Left: Red Tufted Armchair + "GOOD VIBES ONLY" Neon Sign
    const chair = new THREE.Group();
    const redMat = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.65 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.45, 1.1), redMat);
    seat.position.y = 0.4;
    seat.castShadow = true;
    chair.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.95, 0.32), redMat);
    back.position.set(0, 0.85, -0.4);
    back.castShadow = true;
    chair.add(back);
    [-0.58, 0.58].forEach((ax) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.6, 1.1), redMat);
      arm.position.set(ax, 0.56, 0);
      chair.add(arm);
    });
    const legMat = new THREE.MeshStandardMaterial({ color: 0xffbe0b, metalness: 0.3 });
    [[-0.5, -0.4], [0.5, -0.4], [-0.5, 0.4], [0.5, 0.4]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, 0.22, 10), legMat);
      leg.position.set(lx, 0.11, lz);
      chair.add(leg);
    });
    chair.position.set(-4.3, 0, -1.1);
    chair.rotation.y = 0.52;
    this.scene.add(chair);

    const vibesTex = this.makeSignTexture('GOOD VIBES ONLY', '#200f2e', '#ff70a6', '#ff006e');
    const vibesSign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.65),
      new THREE.MeshBasicMaterial({ map: vibesTex })
    );
    vibesSign.position.set(-4.35, 3.1, -3.11);
    this.scene.add(vibesSign);

    // Right: Green Sofa + Pink Cushion + Coffee Table with Green Candle
    const sofa = new THREE.Group();
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x2a9d8f, roughness: 0.7 });
    const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.46, 1.05), greenMat);
    sofaBase.position.y = 0.36;
    sofaBase.castShadow = true;
    sofa.add(sofaBase);
    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 0.28), greenMat);
    sofaBack.position.set(0, 0.8, -0.4);
    sofa.add(sofaBack);
    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.42, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xff70a6, roughness: 0.8 })
    );
    pillow.position.set(-0.55, 0.72, -0.15);
    pillow.rotation.z = 0.22;
    sofa.add(pillow);
    sofa.position.set(4.3, 0, -1.1);
    sofa.rotation.y = -0.52;
    this.scene.add(sofa);

    // Coffee table + glowing green candle
    const table = new THREE.Group();
    const tableTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 0.08, 24),
      new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.5 })
    );
    tableTop.position.y = 0.52;
    table.add(tableTop);
    const tableLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.14, 0.5, 16),
      new THREE.MeshStandardMaterial({ color: 0x3b2416 })
    );
    tableLeg.position.y = 0.25;
    table.add(tableLeg);
    const candle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 0.18, 12),
      new THREE.MeshStandardMaterial({ color: 0x06d6a0, emissive: 0x06d6a0, emissiveIntensity: 0.65 })
    );
    candle.position.y = 0.65;
    table.add(candle);
    this.candleLight = new THREE.PointLight(0x80ffdb, 1.5, 3);
    this.candleLight.position.set(3.55, 0.9, 0.25);
    this.scene.add(this.candleLight);
    table.position.set(3.55, 0, 0.25);
    this.scene.add(table);

    // Ceiling String Lights
    for (let i = -9; i <= 9; i++) {
      const x = i * 0.62;
      const sag = Math.cos((i / 9) * (Math.PI / 2)) * -0.45;
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 10, 10),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffea8a : 0xff9f1c })
      );
      bulb.position.set(x, 4.35 + sag, -2.55);
      this.scene.add(bulb);
      this.stringBulbs.push(bulb);
    }
  }

  buildCenterMic() {
    this.micGroup = new THREE.Group();
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.08, 24), darkMetal);
    base.position.y = 0.04;
    base.receiveShadow = true;
    this.micGroup.add(base);

    this.micRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.035, 12, 32),
      new THREE.MeshBasicMaterial({ color: 0x00f5d4 })
    );
    this.micRing.rotation.x = Math.PI / 2;
    this.micRing.position.y = 0.03;
    this.micGroup.add(this.micRing);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 1.25, 16), chrome);
    pole.position.y = 0.66;
    pole.castShadow = true;
    this.micGroup.add(pole);

    const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 16), chrome);
    micHead.scale.set(0.85, 1.25, 0.85);
    micHead.position.set(0, 1.33, 0.03);
    this.micGroup.add(micHead);

    this.micGroup.position.set(0, 0, 1.35);
    this.scene.add(this.micGroup);
  }

  makeNametagSprite(name, accentColor, isSpeaking = false, isActiveTurn = false) {
    const c = document.createElement('canvas');
    c.width = 340;
    c.height = 110;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 340, 110);

    // Active downward pointer arrow (like Mimic Party!)
    if (isActiveTurn) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(158, 86);
      ctx.lineTo(182, 86);
      ctx.lineTo(170, 106);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(14, 11, 28, 0.85)';
    ctx.strokeStyle = isActiveTurn ? '#ffbe0b' : accentColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(16, 18, 308, 56, 18);
    ctx.fill();
    ctx.stroke();

    if (isSpeaking) {
      ctx.fillStyle = '#06d6a0';
      ctx.beginPath();
      ctx.arc(46, 46, 11, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name.slice(0, 14), isSpeaking ? 182 : 170, 47);

    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.5, 0.48, 1);
    return sprite;
  }

  createAvatarMesh(player) {
    const style = CHARACTER_STYLES[player.avatarId] || CHARACTER_STYLES.orangelegend;
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    const skinMat = new THREE.MeshStandardMaterial({ color: style.skin, roughness: 0.42 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: style.shirt, roughness: 0.55 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: style.pants, roughness: 0.65 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: style.shoes, roughness: 0.4 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });

    // Chunky rounded shoes
    [-0.17, 0.17].forEach((lx) => {
      const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), shoeMat);
      shoe.scale.set(1.0, 0.68, 1.45);
      shoe.position.set(lx, 0.1, 0.05);
      shoe.castShadow = true;
      body.add(shoe);

      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.45, 14), pantsMat);
      leg.position.set(lx, 0.36, 0);
      leg.castShadow = true;
      body.add(leg);
    });

    // Chunky torso
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 0.66, 20), shirtMat);
    torso.position.y = 0.86;
    torso.castShadow = true;
    body.add(torso);

    // Arms with oversized white cartoon gloves
    const makeArm = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.41, 1.06, 0);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.08, 0.38, 12), shirtMat);
      sleeve.position.y = -0.18;
      sleeve.castShadow = true;
      pivot.add(sleeve);
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), gloveMat);
      glove.position.y = -0.4;
      glove.castShadow = true;
      pivot.add(glove);
      pivot.rotation.z = side * 0.22;
      return pivot;
    };
    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);
    body.add(leftArm, rightArm);

    // Head Group
    const head = new THREE.Group();
    head.position.set(0, 1.54, 0);
    body.add(head);

    const headSphere = new THREE.Mesh(new THREE.SphereGeometry(0.37, 24, 20), skinMat);
    headSphere.castShadow = true;
    head.add(headSphere);

    // Expressive eyes
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    [-0.13, 0.13].forEach((ex) => {
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 12), eyeWhiteMat);
      white.position.set(ex, 0.05, 0.31);
      head.add(white);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), eyeMat);
      pupil.position.set(ex, 0.05, 0.355);
      head.add(pupil);
    });

    // Animated mouth
    const mouth = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, 0.045, 0.06),
      new THREE.MeshBasicMaterial({ color: 0x2a0808 })
    );
    mouth.position.set(0, -0.13, 0.34);
    head.add(mouth);

    // Hair / Character uniqueness
    const hairMat = new THREE.MeshStandardMaterial({ color: style.hairColor || 0x3b2f2f, roughness: 0.7 });
    if (style.hairType === 'swept') {
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.39, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), hairMat);
      hair.rotation.x = -0.22;
      hair.position.y = 0.05;
      head.add(hair);
    } else if (style.hairType === 'side') {
      [-0.3, 0.3].forEach((hx) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), hairMat);
        puff.position.set(hx, 0.16, -0.02);
        head.add(puff);
      });
    } else if (style.hairType === 'fin') {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.38, 12), skinMat);
      fin.position.set(0, 0.45, -0.05);
      fin.rotation.x = -0.25;
      head.add(fin);
    } else if (style.hairType === 'catears' || style.hairType === 'dogears') {
      [-0.22, 0.22].forEach((ex, i) => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.26, 10), hairMat);
        ear.position.set(ex, 0.36, 0);
        ear.rotation.z = i === 0 ? 0.3 : -0.3;
        head.add(ear);
      });
    } else if (style.hairType === 'bun') {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 14), hairMat);
      bun.position.set(0, 0.41, -0.08);
      head.add(bun);
    }

    // Accessories
    if (style.accessory === 'glasses' || style.accessory === 'shades') {
      const frameColor = style.accessory === 'shades' ? 0x0b0917 : 0x111111;
      const lensColor = style.accessory === 'shades' ? 0x1b192e : 0xffffff;
      const glassMat = new THREE.MeshStandardMaterial({ color: lensColor, transparent: true, opacity: style.accessory === 'shades' ? 0.92 : 0.35 });
      [-0.13, 0.13].forEach((gx) => {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.016, 8, 18), new THREE.MeshBasicMaterial({ color: frameColor }));
        rim.position.set(gx, 0.05, 0.36);
        head.add(rim);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.075, 14), glassMat);
        lens.position.set(gx, 0.05, 0.355);
        head.add(lens);
      });
    } else if (style.accessory === 'mustache') {
      const stache = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.07), hairMat);
      stache.position.set(0, -0.05, 0.36);
      head.add(stache);
    } else if (style.accessory === 'crown') {
      const crown = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.22, 6),
        new THREE.MeshStandardMaterial({ color: 0xffbe0b, metalness: 0.7, roughness: 0.2 })
      );
      crown.position.set(0, 0.44, 0);
      head.add(crown);
    }

    // Tomato splat decals on face/shirt (hidden until hit!)
    const splatGroup = new THREE.Group();
    const splatMat = new THREE.MeshStandardMaterial({ color: 0xef233c, roughness: 0.25 });
    [
      { x: 0.11, y: 0.04, z: 0.35, r: 0.15 },
      { x: -0.14, y: -0.08, z: 0.34, r: 0.11 },
      { x: 0.02, y: -0.64, z: 0.34, r: 0.18 },
    ].forEach((s) => {
      const blob = new THREE.Mesh(new THREE.SphereGeometry(s.r, 12, 10), splatMat);
      blob.scale.set(1.15, 1.0, 0.25);
      blob.position.set(s.x, s.y, s.z);
      splatGroup.add(blob);
    });
    splatGroup.visible = false;
    head.add(splatGroup);

    // Nametag sprite
    const tagSprite = this.makeNametagSprite(player.name, style.accentColor, false, false);
    tagSprite.position.set(0, 2.12, 0);
    root.add(tagSprite);

    return {
      playerId: player.id,
      playerName: player.name,
      accentColor: style.accentColor,
      root,
      body,
      head,
      mouth,
      leftArm,
      rightArm,
      splatGroup,
      tagSprite,
      homePos: new THREE.Vector3(),
      targetPos: new THREE.Vector3(),
      splatShake: 0,
      celebrating: false,
    };
  }

  setPlayers(players) {
    if (!this.ready) return;

    // Build a stable key so we only rebuild avatars when membership actually changes.
    const newKey = players.map((p) => `${p.id}:${p.name}:${p.avatarId}`).join('|');
    if (this._lastPlayersKey === newKey) return;
    this._lastPlayersKey = newKey;

    this.avatars.forEach((a) => this.scene.remove(a.root));
    this.avatars = [];

    const n = players.length;
    const spacing = n <= 2 ? 1.55 : 1.32;
    const startX = -((n - 1) * spacing) / 2;

    players.forEach((p, idx) => {
      const av = this.createAvatarMesh(p);
      const x = startX + idx * spacing;
      av.homePos.set(x, 0, -0.35);
      av.targetPos.copy(av.homePos);
      av.root.position.copy(av.homePos);
      this.scene.add(av.root);
      this.avatars.push(av);
    });
  }

  refreshNametag(av, isSpeaking, isActiveTurn) {
    // Only rebuild the sprite texture when the displayed state actually changes.
    const tagKey = `${av.playerName}:${isSpeaking}:${isActiveTurn}`;
    if (av._tagKey === tagKey) return;
    av._tagKey = tagKey;
    av.root.remove(av.tagSprite);
    av.tagSprite.material.map.dispose();
    av.tagSprite.material.dispose();
    av.tagSprite = this.makeNametagSprite(av.playerName, av.accentColor, isSpeaking, isActiveTurn);
    av.tagSprite.position.set(0, 2.12, 0);
    av.root.add(av.tagSprite);
  }

  setSceneState({ cameraMode = 'wide', activePlayerId = null, splattedIds = [], winnerIds = [] }) {
    if (!this.ready) return;
    this.cameraMode = cameraMode;
    this.activeTalkerId = activePlayerId;

    this.avatars.forEach((av) => {
      const isTurn = av.playerId === activePlayerId;
      const isSplatted = splattedIds.includes(av.playerId);
      const isWinner = winnerIds.includes(av.playerId);

      av.splatGroup.visible = isSplatted;
      av.celebrating = isWinner;

      if (isTurn && cameraMode === 'perform') {
        // Step directly behind center silver mic!
        av.targetPos.set(0, 0, 0.72);
        this.focusPos.set(0, 1.38, 0.85);
      } else {
        av.targetPos.copy(av.homePos);
      }

      this.refreshNametag(av, isTurn, isTurn);
    });

    if (this.micRing) {
      this.micRing.material.color.setHex(
        cameraMode === 'perform' ? 0xff006e : cameraMode === 'verdict' ? 0xffbe0b : 0x00f5d4
      );
    }
  }

  setAudioLevel(lvl) {
    this.audioLevel = Math.max(0, Math.min(1, lvl));
  }

  setPeerAudioLevel(playerId, lvl) {
    this.peerLevels.set(playerId, Math.max(0, Math.min(1, lvl)));
  }

  launchTomatoesAt(playerIds) {
    if (!this.ready) return;
    playerIds.forEach((pid) => {
      const av = this.avatars.find((a) => a.playerId === pid);
      if (!av) return;

      for (let i = 0; i < 3; i++) {
        setTimeout(() => {
          const tomato = new THREE.Group();
          const fruit = new THREE.Mesh(
            new THREE.SphereGeometry(0.14, 14, 12),
            new THREE.MeshStandardMaterial({ color: 0xef233c, roughness: 0.25 })
          );
          tomato.add(fruit);
          const stem = new THREE.Mesh(
            new THREE.ConeGeometry(0.06, 0.08, 6),
            new THREE.MeshStandardMaterial({ color: 0x06d6a0 })
          );
          stem.position.y = 0.14;
          tomato.add(stem);

          const start = new THREE.Vector3((i % 2 === 0 ? -2.4 : 2.4), 1.4, 5.2);
          tomato.position.copy(start);
          this.scene.add(tomato);

          this.projectiles.push({
            mesh: tomato,
            start,
            targetAv: av,
            t: 0,
          });
        }, i * 200);
      }
    });
  }

  spawnConfettiBurst() {
    if (!this.ready) return;
    const colors = [0xffbe0b, 0x00f5d4, 0xff006e, 0x06d6a0, 0xffffff];
    for (let i = 0; i < 45; i++) {
      const piece = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.09, 0.02),
        new THREE.MeshBasicMaterial({ color: colors[i % colors.length] })
      );
      piece.position.set((Math.random() - 0.5) * 4.5, 3.6 + Math.random() * 1.5, (Math.random() - 0.5) * 2.2);
      this.scene.add(piece);
      this.confetti.push({
        mesh: piece,
        vy: -0.025 - Math.random() * 0.03,
        vx: (Math.random() - 0.5) * 0.03,
        rot: (Math.random() - 0.5) * 0.18,
      });
    }
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    const preset = CAMERA_PRESETS[this.cameraMode] || CAMERA_PRESETS.wide;

    // Smooth camera interpolation + subtle cinematic sway
    const desiredPos = preset.pos.clone();
    const desiredTarget = preset.target.clone();
    if (this.cameraMode === 'perform') {
      desiredPos.x += Math.sin(t * 0.9) * 0.16;
      desiredPos.y += Math.cos(t * 1.2) * 0.06;
    } else if (this.cameraMode === 'lobby' || this.cameraMode === 'podium') {
      desiredPos.x += Math.sin(t * 0.45) * preset.sway;
      desiredPos.y += Math.cos(t * 0.6) * 0.12;
    } else {
      desiredPos.x += Math.sin(t * 0.5) * preset.sway;
    }

    this.camCurrentPos.lerp(desiredPos, 1 - Math.exp(-4.5 * dt));
    this.camCurrentTarget.lerp(desiredTarget, 1 - Math.exp(-4.5 * dt));
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentTarget);

    // Smooth vignette / lighting mood transitions
    this.hemiLight.intensity += (preset.ambient - this.hemiLight.intensity) * 0.08;
    this.keyLight.intensity += (preset.roomDim * 1.35 - this.keyLight.intensity) * 0.08;
    if (this.candleLight) {
      this.candleLight.intensity = 1.3 + Math.sin(t * 11) * 0.25;
    }

    // Pulse floor speakers & back equalizer with audio level
    const pulse = 1 + this.audioLevel * 0.22 + Math.abs(Math.sin(t * 4)) * 0.04;
    this.speakerCones.forEach((cone) => cone.scale.set(pulse, 1, pulse));
    this.eqBars.forEach((bar, i) => {
      const h = 0.25 + (0.25 + this.audioLevel * 1.4) * Math.abs(Math.sin(t * 5.2 + i * 0.7));
      bar.scale.y = h;
    });

    // Animate characters
    this.avatars.forEach((av, idx) => {
      av.root.position.lerp(av.targetPos, 1 - Math.exp(-6.5 * dt));
      const liveVoice = this.peerLevels.get(av.playerId) || 0;
      const isSpotlight = av.playerId === this.activeTalkerId;
      const talkAmt = Math.max(liveVoice, isSpotlight ? this.audioLevel : 0);
      const isTalking = talkAmt > 0.08 || isSpotlight;
      const bounce = av.celebrating
        ? Math.abs(Math.sin(t * 9 + idx)) * 0.26
        : isTalking
        ? Math.abs(Math.sin(t * 10)) * (0.04 + talkAmt * 0.1)
        : Math.sin(t * 2 + idx) * 0.02;
      av.body.position.y = bounce;

      if (av.splatShake > 0) {
        av.splatShake = Math.max(0, av.splatShake - dt * 2.5);
        av.body.rotation.z = Math.sin(t * 42) * 0.18 * av.splatShake;
        av.leftArm.rotation.z = -1.2;
        av.rightArm.rotation.z = 1.2;
      } else if (av.celebrating) {
        av.body.rotation.z = Math.sin(t * 8) * 0.06;
        av.leftArm.rotation.z = -1.8 + Math.sin(t * 12) * 0.35;
        av.rightArm.rotation.z = 1.8 - Math.sin(t * 12) * 0.35;
      } else if (isTalking) {
        av.body.rotation.z = 0;
        av.leftArm.rotation.z = -0.35 - talkAmt * 0.65;
        av.rightArm.rotation.z = 0.35 + talkAmt * 0.65;
      } else {
        av.body.rotation.z = 0;
        av.leftArm.rotation.z = -0.22 + Math.sin(t * 2 + idx) * 0.05;
        av.rightArm.rotation.z = 0.22 - Math.sin(t * 2 + idx) * 0.05;
      }

      // Mouth scale synced with live WebRTC voice or speaking audio
      const mouthOpen = isTalking ? 1 + talkAmt * 4.2 : 1;
      av.mouth.scale.y = mouthOpen;
    });

    // Update flying 3D tomatoes
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt * 2.1;
      const u = Math.min(1, p.t);
      const endPos = p.targetAv.root.position.clone().add(new THREE.Vector3(0, 1.48, 0.34));
      p.mesh.position.lerpVectors(p.start, endPos, u);
      p.mesh.position.y += Math.sin(u * Math.PI) * 1.15;
      p.mesh.rotation.x += 0.25;
      p.mesh.rotation.z += 0.18;

      if (u >= 1) {
        this.scene.remove(p.mesh);
        p.targetAv.splatGroup.visible = true;
        p.targetAv.splatShake = 1.0;
        this.projectiles.splice(i, 1);
      }
    }

    // Update 3D confetti
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.mesh.position.y += c.vy;
      c.mesh.position.x += c.vx;
      c.mesh.rotation.x += c.rot;
      c.mesh.rotation.y += c.rot;
      if (c.mesh.position.y < -0.2) {
        this.scene.remove(c.mesh);
        this.confetti.splice(i, 1);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
