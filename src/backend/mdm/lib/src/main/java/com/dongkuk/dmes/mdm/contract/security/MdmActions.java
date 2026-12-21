package com.dongkuk.dmes.mdm.contract.security;

/**
 * 권한 액션 코드 16종 — ADR-0003 D5 대조표. 화면별 허용 값은 mcm {@code ObjPermCatalog}(gen-obj-perm 생성물)에 있다.
 * DRAFT 소유권 액션 lock·unlock·handover 는 첫 소유권 화면 TSK-08-02 가 이름을 확정했다(TSK-08-02 D4, 공용 기록 D-093).
 */
public final class MdmActions {

    public static final String SEARCH = "search";
    public static final String VIEW = "view";
    public static final String EXPORT = "export";
    public static final String COMPARE = "compare";
    public static final String SAVE = "save";
    public static final String DELETE = "delete";
    public static final String REG = "reg";
    public static final String IMPORT = "import";
    public static final String VALIDATE = "validate";
    public static final String EXECUTE = "execute";
    public static final String COPY = "copy";
    public static final String RESTORE = "restore";
    public static final String LOCK = "lock";
    public static final String UNLOCK = "unlock";
    public static final String HANDOVER = "handover";
    public static final String CONFIRM = "confirm";

    private MdmActions() {
    }
}
