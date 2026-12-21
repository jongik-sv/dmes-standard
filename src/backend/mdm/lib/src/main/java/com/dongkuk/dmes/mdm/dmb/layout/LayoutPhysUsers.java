package com.dongkuk.dmes.mdm.dmb.layout;

import com.dongkuk.dmes.mdm.common.dictionary.ColumnPhysUsers;
import com.dongkuk.dmes.mdm.entity.MdmLayout;
import com.dongkuk.dmes.mdm.entity.MdmLayoutItem;
import com.dongkuk.dmes.mdm.entity.MdmLayoutVer;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.springframework.stereotype.Component;

/**
 * 옛 물리명을 항목으로 쓰는 확정 전문(D-174 ④ 후속 조치, {@link ColumnPhysUsers}). RELEASED 버전 전체(지난 구간 포함)를 보고, 이행 전 스냅샷
 * 버전(LEGACY)은 사전과 무관해 뺀다 — 메타 기록 펼침({@link LayoutColumnUsersSpi})과 같은 기준이다. 레이아웃 하나에 한 줄, 해당 버전을 모은다.
 */
@Component
public class LayoutPhysUsers implements ColumnPhysUsers {

    public static final String KIND = "LAYOUT";

    private final LayoutQueries queries;

    public LayoutPhysUsers(LayoutQueries queries) {
        this.queries = queries;
    }

    @Override
    public List<PhysUser> usersOf(Collection<String> physNames) {
        record Acc(String name, Set<String> vers, Set<String> phys) {
        }
        Map<Long, Acc> byLayout = new LinkedHashMap<>();
        for (List<String> chunk : LayoutQueries.chunks(physNames)) {
            for (Object[] r : queries.itemsUsingColumns(chunk)) {
                MdmLayoutItem item = (MdmLayoutItem) r[0];
                MdmLayout layout = (MdmLayout) r[1];
                MdmLayoutVer ver = (MdmLayoutVer) r[2];
                if (!ver.isReleased() || ver.isLegacySnapshot()) {
                    continue;
                }
                Acc acc = byLayout.computeIfAbsent(layout.getLayoutId(),
                        k -> new Acc(layout.getLayoutName(), new TreeSet<>(), new TreeSet<>()));
                acc.vers().add(ver.getVer() == null ? "" : ver.getVer().toPlainString());
                acc.phys().add(item.getColumnPhys());
            }
        }
        List<PhysUser> out = new ArrayList<>();
        byLayout.forEach((id, a) -> out.add(new PhysUser(KIND, String.valueOf(id), a.name(), List.copyOf(a.vers()),
                List.copyOf(a.phys()))));
        return out;
    }
}
