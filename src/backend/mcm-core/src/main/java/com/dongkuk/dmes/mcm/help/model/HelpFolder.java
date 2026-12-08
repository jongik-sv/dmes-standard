package com.dongkuk.dmes.mcm.help.model;

import java.util.List;

/**
 * 도움말 폴더 하나 — 화면({@code ruleEdit})·위젯({@code widget:rule-calc})·업무 흐름({@code flow:rule}).
 *
 * @param module      화면의 모듈 폴더 이름. 화면이 아니면 null
 * @param objectId    화면 권한을 보는 OBJECT_ID(폴더 이름). 화면이 아니면 null
 * @param pageId      머리 정보 「화면」. 화면이 아니거나 모르면 null
 * @param flowScreens 업무 흐름에 든 화면의 OBJECT_ID
 * @param userCard    {@code ai.gen.md} 글. 없으면 null
 * @param userDocs    user, user-* 순서
 * @param itDocs      it, it-*, it.gen 순서
 * @param contacts    user.md 머리 정보 「담당자」. 없으면 빈 목록 — 모듈·기본 담당자는 {@link HelpLibrary#contactsOf} 가 찾는다
 */
public record HelpFolder(HelpType type, String module, String base, String objectId, String pageId, List<String> flowScreens,
                         String userCard, List<HelpDocument> userDocs, List<HelpDocument> itDocs, List<HelpContact> contacts) {

    public HelpFolder {
        contacts = contacts == null ? List.of() : List.copyOf(contacts);
    }

    /** 담당자 없는 폴더(시험·이전 호출용). */
    public HelpFolder(HelpType type, String module, String base, String objectId, String pageId, List<String> flowScreens,
                      String userCard, List<HelpDocument> userDocs, List<HelpDocument> itDocs) {
        this(type, module, base, objectId, pageId, flowScreens, userCard, userDocs, itDocs, List.of());
    }

    public List<HelpDocument> docs(HelpAudience audience) {
        return audience == HelpAudience.USER ? userDocs : itDocs;
    }

    public HelpDocument doc(HelpAudience audience, String doc) {
        for (HelpDocument d : docs(audience)) {
            if (d.doc().equals(doc)) return d;
        }
        return null;
    }

    /** 문서 이름을 적지 않은 주소의 문서 — user, IT 는 it(없으면 it.gen). 없으면 null. */
    public HelpDocument main(HelpAudience audience) {
        if (audience == HelpAudience.USER) return doc(audience, "user");
        HelpDocument it = doc(audience, "it");
        return it != null ? it : doc(audience, "it.gen");
    }

    /** 목록에서 묶는 이름. */
    public String group() {
        return switch (type) {
            case WIDGET -> "위젯";
            case FLOW -> "업무 흐름";
            case SCREEN -> switch (module) {
                case "mcm" -> "공통관리";
                case "mdm" -> "마루 MDM";
                case "mls" -> "물류";
                default -> module;
            };
        };
    }
}
