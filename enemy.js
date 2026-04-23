// ============================================================
//  enemy.js — 좀비 적 생성 및 경로 이동
//  역할: 적 메시 생성, 웨이포인트 기반 이동, HP 관리
// ============================================================

/**
 * 적이 따라갈 웨이포인트 경로 (전역 상수)
 * 맵의 길(Path)과 일치하는 좌표 배열
 * Three.js 좌표계: X(좌우), Y(상하), Z(앞뒤)
 */
const ENEMY_PATH = [
  new THREE.Vector3(-22,  0,  0),   // 시작: 왼쪽 끝
  new THREE.Vector3(-10,  0,  0),   // 직진
  new THREE.Vector3(-10,  0, 10),   // 꺾임
  new THREE.Vector3( 10,  0, 10),   // 직진
  new THREE.Vector3( 10,  0, -10),  // 꺾임
  new THREE.Vector3( 22,  0, -10),  // 도착: 성 방향
];

// ─── 적 도달 목표 (성) 위치 ───
const CASTLE_POSITION = new THREE.Vector3(22, 0, -10);

/**
 * Enemy 클래스 (좀비 1마리)
 * @param {THREE.Scene} scene
 * @param {Function} onReachCastle  - 성에 도달했을 때 콜백 (데미지 처리)
 * @param {Function} onDied         - 사망 시 콜백 (킬 카운트 등)
 */
class Enemy {
  constructor(scene, onReachCastle, onDied) {
    this.scene = scene;
    this.onReachCastle = onReachCastle;
    this.onDied = onDied;

    // ── 적 스탯 ──
    this.hp        = 50;        // 최대 HP
    this.maxHp     = 50;
    this.speed     = 4.5;       // 이동 속도 (단위/초)
    this.damage    = 10;        // 성에 입히는 데미지
    this.isDead    = false;     // 사망 여부
    this.reached   = false;     // 성 도달 여부 (중복 호출 방지)

    // ── 경로 추적 ──
    this.pathIndex = 0;         // 현재 목표 웨이포인트 인덱스

    // ── 메시 생성 ──
    this.mesh   = this._createMesh();
    this.hpBar  = this._createHpBar();
    this.scene.add(this.mesh);
    this.scene.add(this.hpBar);

    // 시작 위치를 경로 첫 지점으로 설정
    this.mesh.position.copy(ENEMY_PATH[0]);
    this.hpBar.position.copy(ENEMY_PATH[0]).y += 2.5;

    console.log('[Enemy] 좀비 생성! 경로 포인트 수:', ENEMY_PATH.length);
  }

  // ────────────────────────────────────────
  //  좀비 외형 생성 (초록 덩어리)
  // ────────────────────────────────────────
  _createMesh() {
    const group = new THREE.Group();

    // 몸통
    const bodyGeo = new THREE.BoxGeometry(0.7, 1.0, 0.5);
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x44aa44 });
    const body    = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = 0.5;
    body.castShadow = true;
    group.add(body);

    // 머리
    const headGeo = new THREE.BoxGeometry(0.55, 0.55, 0.55);
    const headMat = new THREE.MeshLambertMaterial({ color: 0x88cc44 });
    const head    = new THREE.Mesh(headGeo, headMat);
    head.position.y = 1.3;
    head.castShadow = true;
    group.add(head);

    // 팔 (좌)
    const armGeo = new THREE.BoxGeometry(0.2, 0.7, 0.2);
    const armMat = new THREE.MeshLambertMaterial({ color: 0x44aa44 });
    const armL   = new THREE.Mesh(armGeo, armMat);
    armL.position.set(-0.5, 0.6, 0);
    armL.rotation.z = 0.4; // 좀비처럼 팔 뻗음
    group.add(armL);

    // 팔 (우)
    const armR = new THREE.Mesh(armGeo, armMat);
    armR.position.set(0.5, 0.6, 0);
    armR.rotation.z = -0.4;
    group.add(armR);

    return group;
  }

  // ────────────────────────────────────────
  //  HP 바 (빨간 평면, 카메라를 향해 항상 정면)
  // ────────────────────────────────────────
  _createHpBar() {
    const group = new THREE.Group();

    // 배경 (회색)
    const bgGeo  = new THREE.PlaneGeometry(1.2, 0.18);
    const bgMat  = new THREE.MeshBasicMaterial({ color: 0x333333, side: THREE.DoubleSide });
    const bg     = new THREE.Mesh(bgGeo, bgMat);
    group.add(bg);

    // HP 채움 (빨간색)
    const fillGeo  = new THREE.PlaneGeometry(1.2, 0.18);
    const fillMat  = new THREE.MeshBasicMaterial({ color: 0xff2222, side: THREE.DoubleSide });
    this.hpFill    = new THREE.Mesh(fillGeo, fillMat);
    this.hpFill.position.z = 0.01; // 살짝 앞으로
    group.add(this.hpFill);

    return group;
  }

  // ────────────────────────────────────────
  //  데미지 처리
  //  @param {number} amount - 받을 데미지
  // ────────────────────────────────────────
  takeDamage(amount) {
    if (this.isDead) return;

    this.hp -= amount;
    console.log(`[Enemy] 데미지 ${amount} 받음. 남은 HP: ${this.hp}`);

    // HP 바 업데이트
    const ratio = Math.max(0, this.hp / this.maxHp);
    this.hpFill.scale.x = ratio;               // X 방향으로 줄임
    this.hpFill.position.x = -(1 - ratio) * 0.6; // 왼쪽 정렬 유지

    // HP가 0 이하이면 사망
    if (this.hp <= 0) {
      this._die();
    }
  }

  // ────────────────────────────────────────
  //  사망 처리
  // ────────────────────────────────────────
  _die() {
    this.isDead = true;
    this.scene.remove(this.mesh);
    this.scene.remove(this.hpBar);
    console.log('[Enemy] 좀비 사망!');
    if (this.onDied) this.onDied();
  }

  // ────────────────────────────────────────
  //  매 프레임 — 이동 업데이트
  //  @param {number} delta - 경과 시간(초)
  //  @param {THREE.Camera} camera - HP 바를 카메라 방향으로 돌리기 위해 필요
  // ────────────────────────────────────────
  update(delta, camera) {
    if (this.isDead || this.reached) return;

    // 목표 웨이포인트
    const target = ENEMY_PATH[this.pathIndex];
    const pos    = this.mesh.position;

    // 목표 방향 벡터
    const dir = new THREE.Vector3().subVectors(target, pos);
    const dist = dir.length();

    if (dist < 0.2) {
      // 웨이포인트 도달 → 다음 포인트로
      this.pathIndex++;

      if (this.pathIndex >= ENEMY_PATH.length) {
        // ── 모든 경로 완주 → 성 도달 ──
        this.reached = true;
        this.scene.remove(this.mesh);
        this.scene.remove(this.hpBar);
        console.log('[Enemy] 성에 도달! 데미지:', this.damage);
        if (this.onReachCastle) this.onReachCastle(this.damage);
        return;
      }
    } else {
      // 이동
      dir.normalize();
      pos.addScaledVector(dir, this.speed * delta);

      // 이동 방향으로 메시 회전
      const angle = Math.atan2(dir.x, dir.z);
      this.mesh.rotation.y = angle;
    }

    // HP 바 위치 동기화
    this.hpBar.position.set(pos.x, pos.y + 2.2, pos.z);

    // HP 바를 항상 카메라 쪽으로 향하게
    if (camera) {
      this.hpBar.lookAt(camera.position);
    }

    // 좀비 흔들림 애니메이션 (간단한 bob)
    this.mesh.position.y = Math.sin(Date.now() * 0.005) * 0.08;
  }

  // 외부에서 위치 접근 용
  getPosition() {
    return this.mesh.position;
  }
}

// ────────────────────────────────────────
//  EnemySpawner — 일정 시간마다 적을 소환
// ────────────────────────────────────────
class EnemySpawner {
  /**
   * @param {THREE.Scene}  scene
   * @param {Function}     onReachCastle
   * @param {Function}     onDied
   * @param {number}       interval  - 소환 간격(초)
   */
  constructor(scene, onReachCastle, onDied, interval = 3.0) {
    this.scene          = scene;
    this.onReachCastle  = onReachCastle;
    this.onDied         = onDied;
    this.interval       = interval;
    this.timer          = 0;
    this.enemies        = [];   // 현재 살아있는 적 목록
    this.active         = true; // false이면 소환 중지
  }

  // 매 프레임 호출
  update(delta, camera) {
    if (!this.active) return;

    // 소환 타이머
    this.timer += delta;
    if (this.timer >= this.interval) {
      this.timer = 0;
      this._spawnEnemy();
    }

    // 살아있는 적만 업데이트
    this.enemies = this.enemies.filter(e => !e.isDead && !e.reached);
    for (const enemy of this.enemies) {
      enemy.update(delta, camera);
    }
  }

  _spawnEnemy() {
    const enemy = new Enemy(this.scene, this.onReachCastle, this.onDied);
    this.enemies.push(enemy);
    console.log('[Spawner] 좀비 소환! 현재 적 수:', this.enemies.length);
  }

  // 모든 적 제거 (재시작 시)
  clearAll() {
    for (const e of this.enemies) {
      this.scene.remove(e.mesh);
      this.scene.remove(e.hpBar);
    }
    this.enemies = [];
  }

  // 현재 살아있는 적 배열 반환
  getAliveEnemies() {
    return this.enemies.filter(e => !e.isDead && !e.reached);
  }
}
