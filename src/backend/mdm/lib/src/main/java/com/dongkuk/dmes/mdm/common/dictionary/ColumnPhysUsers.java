package com.dongkuk.dmes.mdm.common.dictionary;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 사전 컬럼 물리명을 쓰는 확정본 찾기 SPI(D-174 ④ 「후속 조치」). 용어를 바꿔 컬럼 이름이 바뀔 때, 옛 물리명을 그대로 쓰는 확정 전문 레이아웃·ERD
 * 모델을 확인 창에 보인다. 화면 패키지 경계(C5) 때문에 전문({@code dmb.layout})·ERD({@code dma.erdEdit})가 각각 구현하고 용어 쪽은 이 목록만 쓴다
 * ({@code LayoutColumnUsers} 와 같은 방식). 목록은 저장하지 않고 부를 때마다 조회한다.
 */
public interface ColumnPhysUsers {

    /** 이 물리명들(저장된 글자 그대로, ERD 는 대소문자 무시)을 쓰는 확정본. 비면 빈 목록. */
    List<PhysUser> usersOf(Collection<String> physNames);

    /** 확정본 한 건 — 종류(LAYOUT·ERD), 대상 ID·이름, 해당 버전, 그 대상이 쓰는 옛 물리명. */
    record PhysUser(String kind, String targetId, String targetName, List<String> vers, List<String> physNames) {

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("kind", kind);
            m.put("targetId", targetId);
            m.put("targetName", targetName);
            m.put("vers", vers);
            m.put("physNames", physNames);
            return m;
        }
    }
}
