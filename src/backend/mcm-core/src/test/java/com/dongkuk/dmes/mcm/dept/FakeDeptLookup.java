package com.dongkuk.dmes.mcm.dept;

import java.util.ArrayList;
import java.util.List;

/**
 * 시험용 부서 조회 — MDM 마루 코드 DEPT 대신 고정 목록을 준다. {@link #down()} 이면 MDM 장애처럼 {@link DeptUnavailableException} 을 던진다.
 * 넣은 순서가 보일 순서다.
 */
public class FakeDeptLookup implements DeptLookup {

    private final List<Depts.Dept> list = new ArrayList<>();
    private volatile boolean down;
    private final java.util.concurrent.atomic.AtomicInteger snapshots = new java.util.concurrent.atomic.AtomicInteger();

    /** 최상위 부서. */
    public FakeDeptLookup with(String code, String name) {
        return with(code, name, null);
    }

    /** upperCode 아래 부서. */
    public synchronized FakeDeptLookup with(String code, String name, String upperCode) {
        list.add(new Depts.Dept(code, name, null, upperCode));
        return this;
    }

    /** 목록·장애·호출 수를 처음으로 돌린다(컨텍스트를 공유하는 시험의 정리용). */
    public synchronized FakeDeptLookup clear() {
        list.clear();
        down = false;
        snapshots.set(0);
        return this;
    }

    /** snapshot() 호출 수(snapshotOrEmpty 포함). */
    public int snapshots() {
        return snapshots.get();
    }

    /** MDM 장애 흉내 — snapshot() 이 던진다. */
    public FakeDeptLookup down() {
        this.down = true;
        return this;
    }

    @Override
    public synchronized Depts snapshot() {
        snapshots.incrementAndGet();
        if (down) {
            throw new DeptUnavailableException(new IllegalStateException("시험: MDM 장애"));
        }
        return new Depts(list);
    }
}
