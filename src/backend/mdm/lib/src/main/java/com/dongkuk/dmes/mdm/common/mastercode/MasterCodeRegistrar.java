package com.dongkuk.dmes.mdm.common.mastercode;

import static com.dongkuk.dmes.mdm.common.support.MdmErrors.invalid;
import static com.dongkuk.dmes.mdm.common.support.MdmStrings.trimToNull;

import com.dongkuk.dmes.mdm.common.security.MdmCurrentUser;
import com.dongkuk.dmes.mdm.common.support.MaruHeaderRules;
import com.dongkuk.dmes.mdm.common.support.MdmErrors;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import com.dongkuk.dmes.mdm.contract.mastercode.MasterCodeConventions;
import com.dongkuk.dmes.mdm.contract.mastercode.MasterCodeSourceKind;
import com.dongkuk.dmes.mdm.contract.version.VersionKind;
import com.dongkuk.dmes.mdm.contract.version.VersionRef;
import com.dongkuk.dmes.mdm.contract.version.VersionTarget;
import com.dongkuk.dmes.mdm.entity.MdmCode;
import com.dongkuk.dmes.mdm.entity.MdmCodeVer;
import com.dongkuk.dmes.mdm.repository.MdmCodeRepository;
import com.dongkuk.dmes.mdm.repository.MdmDataRepository;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Component;

/**
 * 마루 코드 새 등록 본문 — 코드(CREATED) + v1.000 DRAFT(등록자 선점) + BASE 를 한 액션에서 쓴다(codeMng I7·I9~I11).
 * 마루 코드 관리({@code codeMng} reg)와 새 마루 코드 팝업({@code codeRegPop}, D-168)이 같이 쓴다. 역할은 보지 않는다 — 부르는
 * 쪽이 정한다(codeMng 는 담당자 가드, 팝업은 BFF 의 OBJECT_ID × 동작). 트랜잭션은 부르는 OASIS action 이 건다.
 */
@Component
public class MasterCodeRegistrar {

    /** 등록 결과 — DRAFT 의 버전·ROW_VERSION·소유자. */
    public record Registered(String maruCodeId, String ver, long rowVersion, String ownerId) {
    }

    private final EntityManager entityManager;
    private final MdmCodeRepository codes;
    private final MdmDataRepository data;
    private final MasterCodeVersionSegments segments;
    private final MdmCurrentUser currentUser;

    public MasterCodeRegistrar(EntityManager entityManager, MdmCodeRepository codes, MdmDataRepository data,
                               MasterCodeVersionSegments segments, MdmCurrentUser currentUser) {
        this.entityManager = entityManager;
        this.codes = codes;
        this.data = data;
        this.segments = segments;
        this.currentUser = currentUser;
    }

    /**
     * @param lvlCnt  계층 칸 수 0~5, null 이면 0
     * @param sourceKind 비우거나 MDM 만(I8)
     * @param codeLen 코드 값 길이(D-162 CODE_LEN), null 이면 미정
     * @param moduleCds 사용 모듈(V21, 콤마로 이음), 비면 지정 안 함
     */
    public Registered register(String maruCodeId, String maruCodeName, String description, Integer lvlCnt,
                               String sourceKind, Integer codeLen, String moduleCds) {
        String id = trimToNull(maruCodeId);
        MaruHeaderRules.requireValidId(id, MaruHeaderRules.CODE); // I9
        String name = MaruHeaderRules.requireName(maruCodeName);
        String desc = MaruHeaderRules.requireDescription(description);
        int lvl = lvlCnt == null ? MasterCodeConventions.LVL_CNT_DEFAULT : lvlCnt;
        if (lvl < MasterCodeConventions.LVL_CNT_MIN || lvl > MasterCodeConventions.LVL_CNT_MAX) {
            throw invalid("계층 칸 수는 " + MasterCodeConventions.LVL_CNT_MIN + "~" + MasterCodeConventions.LVL_CNT_MAX
                    + " 이어야 합니다");
        }
        String source = trimToNull(sourceKind);
        if (source != null && !MasterCodeSourceKind.MDM.name().equals(source)) {
            throw invalid("등록은 MDM 원천만 받습니다"); // I8
        }
        if (codeLen != null && codeLen < 1) {
            throw invalid("코드 길이는 1 이상이어야 합니다");
        }
        String modules = MasterCodeModules.normalize(moduleCds);
        if (codes.existsById(id) || data.existsById(id)) {
            throw MdmErrors.of(MdmErrorCode.MARU_ID_NAMESPACE_CONFLICT); // I10
        }

        String userId = currentUser.userId();
        MdmCode code = new MdmCode(id, name, MasterCodeSourceKind.MDM.name());
        code.setDescription(desc);
        code.setLvlCnt(lvl);
        code.setCodeLen(codeLen);
        code.setModuleCds(modules);
        entityManager.persist(code);

        MdmCodeVer ver = new MdmCodeVer(id, MasterCodeConventions.FIRST_VER, VersionKind.MAJOR.name());
        ver.setOwnerId(userId); // I11 — 클라이언트 값이 아니라 요청 사용자
        entityManager.persist(ver);
        entityManager.flush();

        segments.createBaseCategory(new VersionRef(VersionTarget.MASTER_CODE, id, MasterCodeConventions.FIRST_VER));
        return new Registered(id, MasterCodeConventions.FIRST_VER.toPlainString(), ver.getRowVersion(), userId);
    }
}
