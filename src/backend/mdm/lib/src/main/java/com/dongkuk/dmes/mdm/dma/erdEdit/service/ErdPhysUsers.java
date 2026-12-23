package com.dongkuk.dmes.mdm.dma.erdEdit.service;

import com.dongkuk.dmes.mdm.common.dictionary.ColumnPhysUsers;
import com.dongkuk.dmes.mdm.dma.erdEdit.model.ErdColumn;
import com.dongkuk.dmes.mdm.dma.erdEdit.model.ErdModel;
import com.dongkuk.dmes.mdm.dma.erdEdit.model.ErdModelCodec;
import com.dongkuk.dmes.mdm.entity.MdmErdModel;
import com.dongkuk.dmes.mdm.entity.MdmErdModelVer;
import com.dongkuk.dmes.mdm.repository.MdmErdModelRepository;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * 옛 물리명을 컬럼으로 쓰는 확정 ERD 모델(D-174 ④ 후속 조치, {@link ColumnPhysUsers}). 모델마다 가장 큰 RELEASED 버전의 모델 JSON 컬럼 물리명을
 * 대소문자 무시로 본다 — DDL 은 마지막 확정본을 따른다. 모델 JSON 을 읽지 못하면 그 모델은 건너뛴다.
 */
@Component
public class ErdPhysUsers implements ColumnPhysUsers {

    private static final Logger log = LoggerFactory.getLogger(ErdPhysUsers.class);
    public static final String KIND = "ERD";

    private final ErdModelStore store;
    private final MdmErdModelRepository models;

    public ErdPhysUsers(ErdModelStore store, MdmErdModelRepository models) {
        this.store = store;
        this.models = models;
    }

    @Override
    public List<PhysUser> usersOf(Collection<String> physNames) {
        Set<String> wanted = new LinkedHashSet<>();
        for (String p : physNames) {
            if (p != null && !p.isBlank()) {
                wanted.add(p.trim().toUpperCase(Locale.ROOT));
            }
        }
        if (wanted.isEmpty()) {
            return List.of();
        }
        List<MdmErdModel> all = new ArrayList<>(models.findAll());
        all.sort(Comparator.comparing(MdmErdModel::getErdModelId));
        List<PhysUser> out = new ArrayList<>();
        for (MdmErdModel model : all) {
            MdmErdModelVer released = store.latestReleased(model.getErdModelId()).orElse(null);
            if (released == null) {
                continue;
            }
            ErdModel parsed;
            try {
                parsed = ErdModelCodec.read(released.getModelJson());
            } catch (IllegalArgumentException e) {
                log.warn("[erdPhysUsers] 모델 JSON 을 읽지 못해 건너뜀 model={} ver={} — {}", model.getErdModelId(), released.getVer(),
                        e.getMessage());
                continue;
            }
            Set<String> hits = new TreeSet<>();
            for (ErdColumn col : parsed.columns.values()) {
                String phys = col == null || col.phys == null ? null : col.phys.trim().toUpperCase(Locale.ROOT);
                if (phys != null && wanted.contains(phys)) {
                    hits.add(phys);
                }
            }
            if (!hits.isEmpty()) {
                String ver = released.getVer() == null ? "" : released.getVer().toPlainString();
                out.add(new PhysUser(KIND, model.getErdModelId(), model.getModelName(), List.of(ver), List.copyOf(hits)));
            }
        }
        return out;
    }
}
