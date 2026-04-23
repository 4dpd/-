// ============================================================
//  tower.js — 타워 배치 및 자동 공격
//  역할: 타워 메시 생성, 범위 내 적 탐지, 발사체(총알) 처리
// ============================================================

/**
 * Tower 클래스 — 배치된 타워 1기
 * @param {THREE.Scene}  scene
 * @param {THREE.Vector3} position - 배치 위치
 */
class Tower {
  constructor(scene, position) {
    this.scene    = scene;

    // ── 타워 스탯 ──
    this.range      = 8;       // 공격 범위 (단위)
    this.damage     = 15;      // 발사체 1발 데미지
    this.fireRate   = 1.2;     // 초당 발사 횟수
    this.fireCool   = 0;       // 현재 쿨다운 (초)
    this.isActive   = true;

    // ── 발사체 목록 ──
    this.bullets = [];

    // ── 메시 생성 ──
    this.mesh = this._createMesh();
    this.mesh.position.copy(position);
    this.mesh.position.y = 0; // 바닥에 붙임
    this.scene.add(this.mesh);

    // ── 범위 표시 원 (배치 직후 잠시 보여줌) ──
    this.rangeIndicator = this._createRangeIndicator();
    this.rangeIndicator.position.copy(position);
    this.rangeIndicator.position.y = 0.05;
    this.scene.add(this.rangeIndicator);

    // 3초 후 범위 표시 제거
    setTimeout(() => {
      this.scene.remove(this.rangeIndicator);
    }, 3000);

    console.log('[Tower] 타워 배치 완료. 위치:', position, '범위:', this.range);
  }

  // ────────────────────────────────────────
  //  타워 외형 (돌 기둥 + 포탑)
  // ────────────────────────────────────────
  _createMesh() {
    const group = new THREE.Group();

    // 기단 (넓적한 돌)
    const baseGeo = new THREE.BoxGeometry(1.2, 0.4, 1.2);
    const baseMat = new THREE.MeshLambertMaterial({ color: 0x888888 });
    const base    = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = 0.2;
    base.castShadow  = true;
    base.receiveShadow = true;
    group.add(base);

    // 탑 몸통
    const towerGeo = new THREE.CylinderGeometry(0.45, 0.55, 2.0, 8);
    const towerMat = new THREE.MeshLambertMaterial({ color: 0x999999 });
    const tower    = new THREE.Mesh(towerGeo, towerMat);
    tower.position.y = 1.4;
    tower.castShadow = true;
    group.add(tower);

    // 포탑 머리
    const headGeo = new THREE.BoxGeometry(0.7, 0.5, 0.7);
    const headMat = new THREE.MeshLambertMaterial({ color: 0x555555 });
    const head    = new THREE.Mesh(headGeo, headMat);
    head.position.y = 2.65;
    group.add(head);
    this._turretHead = head; // 회전시킬 포탑 참조 저장

    // 포신 (총구)
    const barrelGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.8, 6);
    const barrelMat = new THREE.MeshLambertMaterial({ color: 0x333333 });
    this._barrel    = new THREE.Mesh(barrelGeo, barrelMat);
    this._barrel.rotation.x = Math.PI / 2; // 수평으로 눕힘
    this._barrel.position.set(0, 2.65, 0.7);
    group.add(this._barrel);

    return group;
  }

  // ────────────────────────────────────────
  //  범위 표시 원
  // ────────────────────────────────────────
  _createRangeIndicator() {
    const geo = new THREE.RingGeometry(this.range - 0.1, this.range, 32);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffff00,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.35,
    });
    return new THREE.Mesh(geo, mat);
  }

  // ────────────────────────────────────────
  //  매 프레임 업데이트
  //  @param {number}  delta   - 경과 시간(초)
  //  @param {Enemy[]} enemies - 현재 살아있는 적 배열
  // ────────────────────────────────────────
  update(delta, enemies) {
    if (!this.isActive) return;

    // 쿨다운 감소
    this.fireCool -= delta;

    // 범위 내 가장 가까운 적 탐지
    const target = this._findClosestEnemy(enemies);

    if (target) {
      // 포탑 머리를 적 방향으로 회전
      const dir = new THREE.Vector3().subVectors(
        target.getPosition(),
        this.mesh.position
      );
      const angle = Math.atan2(dir.x, dir.z);
      if (this._turretHead) this._turretHead.rotation.y = angle;
      if (this._barrel)     this._barrel.rotation.y = angle - Math.PI / 2;

      // 쿨다운이 끝났으면 발사
      if (this.fireCool <= 0) {
        this.fireCool = 1 / this.fireRate;
        this._shootAt(target);
      }
    }

    // 발사체 업데이트
    this._updateBullets(delta);
  }

  // ────────────────────────────────────────
  //  범위 내 가장 경로를 많이 진행한 적 찾기
  // ────────────────────────────────────────
  _findClosestEnemy(enemies) {
    let best     = null;
    let bestDist = Infinity;

    for (const enemy of enemies) {
      if (enemy.isDead || enemy.reached) continue;

      const dist = this.mesh.position.distanceTo(enemy.getPosition());
      if (dist <= this.range && dist < bestDist) {
        bestDist = dist;
        best     = enemy;
      }
    }

    return best;
  }

  // ────────────────────────────────────────
  //  발사체 생성
  // ────────────────────────────────────────
  _shootAt(enemy) {
    const bulletGeo = new THREE.SphereGeometry(0.18, 6, 6);
    const bulletMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
    const bulletMesh = new THREE.Mesh(bulletGeo, bulletMat);

    // 포신 끝에서 발사
    bulletMesh.position.copy(this.mesh.position);
    bulletMesh.position.y = 2.65;

    this.scene.add(bulletMesh);

    this.bullets.push({
      mesh:   bulletMesh,
      target: enemy,
      speed:  18,       // 발사체 속도
      damage: this.damage,
      active: true,
    });

    console.log('[Tower] 발사! 타겟 HP:', enemy.hp);
  }

  // ────────────────────────────────────────
  //  발사체 이동 및 충돌 처리
  // ────────────────────────────────────────
  _updateBullets(delta) {
    this.bullets = this.bullets.filter(b => b.active);

    for (const bullet of this.bullets) {
      if (!bullet.active) continue;

      // 타겟이 죽었으면 발사체 제거
      if (bullet.target.isDead || bullet.target.reached) {
        this.scene.remove(bullet.mesh);
        bullet.active = false;
        continue;
      }

      // 발사체를 타겟 방향으로 이동
      const targetPos = bullet.target.getPosition().clone();
      targetPos.y = 2.65; // 적 중앙 높이

      const dir  = new THREE.Vector3().subVectors(targetPos, bullet.mesh.position);
      const dist = dir.length();

      if (dist < 0.4) {
        // ── 충돌! ──
        bullet.target.takeDamage(bullet.damage);
        this.scene.remove(bullet.mesh);
        bullet.active = false;

        // 충돌 이펙트 (작은 섬광)
        this._spawnHitEffect(bullet.mesh.position.clone());
      } else {
        dir.normalize();
        bullet.mesh.position.addScaledVector(dir, bullet.speed * delta);
      }
    }
  }

  // ────────────────────────────────────────
  //  충돌 이펙트 (노란 점 → 빠르게 사라짐)
  // ────────────────────────────────────────
  _spawnHitEffect(position) {
    const geo  = new THREE.SphereGeometry(0.4, 6, 6);
    const mat  = new THREE.MeshBasicMaterial({
      color: 0xffaa00,
      transparent: true,
      opacity: 0.9,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(position);
    this.scene.add(mesh);

    // 0.15초 후 제거
    setTimeout(() => {
      this.scene.remove(mesh);
    }, 150);
  }

  // 씬에서 타워 제거
  destroy() {
    this.isActive = false;
    this.scene.remove(this.mesh);
    this.scene.remove(this.rangeIndicator);
    for (const b of this.bullets) {
      this.scene.remove(b.mesh);
    }
    this.bullets = [];
  }
}

// ────────────────────────────────────────
//  TowerManager — 타워 배치 및 전체 관리
// ────────────────────────────────────────
class TowerManager {
  /**
   * @param {THREE.Scene}  scene
   * @param {THREE.Camera} camera   - 레이캐스팅으로 배치 위치 계산
   * @param {THREE.WebGLRenderer} renderer
   */
  constructor(scene, camera, renderer) {
    this.scene    = scene;
    this.camera   = camera;
    this.renderer = renderer;
    this.towers   = [];       // 배치된 타워 목록
    this.placingMode = false; // T키를 눌렀을 때 배치 모드
    this.active   = true;

    // ── 바닥 평면 (레이캐스팅 대상) ──
    // 클릭 위치를 3D 좌표로 변환하기 위해 보이지 않는 평면 사용
    this.groundPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(100, 100),
      new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
    );
    this.groundPlane.rotation.x = -Math.PI / 2;
    this.scene.add(this.groundPlane);

    // 배치 미리보기 메시 (반투명)
    this._previewMesh = this._createPreview();
    this.scene.add(this._previewMesh);
    this._previewMesh.visible = false;

    this._raycaster = new THREE.Raycaster();
    this._mouse     = new THREE.Vector2();

    this._registerEvents();
  }

  _createPreview() {
    const geo = new THREE.CylinderGeometry(0.45, 0.55, 2.0, 8);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x00ffcc,
      transparent: true,
      opacity: 0.45,
      wireframe: false,
    });
    return new THREE.Mesh(geo, mat);
  }

  _registerEvents() {
    // T 키: 배치 모드 토글
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.code === 'KeyT') {
        this.placingMode = !this.placingMode;
        this._previewMesh.visible = this.placingMode;
        console.log('[TowerManager] 배치 모드:', this.placingMode);
      }
    });

    // 마우스 이동: 미리보기 위치 업데이트
    window.addEventListener('mousemove', (e) => {
      if (!this.placingMode) return;
      const rect = this.renderer.domElement.getBoundingClientRect();
      this._mouse.x = ((e.clientX - rect.left) / rect.width)  * 2 - 1;
      this._mouse.y = -((e.clientY - rect.top)  / rect.height) * 2 + 1;
      this._updatePreview();
    });

    // 클릭: 타워 배치 확정
    window.addEventListener('click', (e) => {
      if (!this.placingMode || !this.active) return;
      const pos = this._getGroundPosition();
      if (pos) {
        this._placeTower(pos);
        this.placingMode = false;
        this._previewMesh.visible = false;
      }
    });
  }

  // 마우스 위치에 해당하는 3D 좌표 반환
  _getGroundPosition() {
    this._raycaster.setFromCamera(this._mouse, this.camera);
    const hits = this._raycaster.intersectObject(this.groundPlane);
    return hits.length > 0 ? hits[0].point : null;
  }

  // 미리보기 메시 위치 업데이트
  _updatePreview() {
    const pos = this._getGroundPosition();
    if (pos) {
      this._previewMesh.position.set(pos.x, 1.0, pos.z);
    }
  }

  // 타워 실제 배치
  _placeTower(position) {
    const tower = new Tower(this.scene, position);
    this.towers.push(tower);
    console.log('[TowerManager] 타워 설치 완료! 총 타워:', this.towers.length);
  }

  // ── 매 프레임 업데이트 ──
  update(delta, enemies) {
    for (const tower of this.towers) {
      tower.update(delta, enemies);
    }
  }

  // 모든 타워 제거 (재시작)
  clearAll() {
    for (const t of this.towers) t.destroy();
    this.towers = [];
  }
}
