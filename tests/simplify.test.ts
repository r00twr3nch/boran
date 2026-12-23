import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { thin } from '../src/render/simplify';

describe('örgü seyreltme', () => {
  const g = new THREE.SphereGeometry(1, 64, 48);
  it('üçgeni azaltır, köşe belleğini paylaşır', () => {
    const q = thin(g, 0.25);
    expect(q.index!.count).toBeLessThan(g.index!.count * 0.2);
    expect(q.index!.count).toBeGreaterThan(200);
    expect(q.attributes.position).toBe(g.attributes.position);
  });
  it('biçim hücre boyundan fazla kaymaz ve yüzler dışa bakmayı sürdürür', () => {
    const q = thin(g, 0.12);
    const p = q.attributes.position;
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    let out = 0;
    const n = q.index!.count / 3;
    for (let i = 0; i < n; i++) {
      a.fromBufferAttribute(p, q.index!.getX(i * 3));
      b.fromBufferAttribute(p, q.index!.getX(i * 3 + 1));
      c.fromBufferAttribute(p, q.index!.getX(i * 3 + 2));
      const m = a.clone().add(b).add(c).divideScalar(3);
      expect(m.length()).toBeGreaterThan(0.86);
      if (b.sub(a).cross(c.sub(a)).dot(m) > 0) out++;
    }
    expect(out / n).toBeGreaterThan(0.97);
  });
});
