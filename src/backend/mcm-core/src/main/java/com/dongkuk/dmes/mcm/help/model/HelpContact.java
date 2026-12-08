package com.dongkuk.dmes.mcm.help.model;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 도움말 담당자 한 사람 — 화면 user.md 의 「담당자」 또는 {@code help/contacts.md}(모듈·기본).
 *
 * @param name  이름(필수)
 * @param dept  부서. 없으면 null
 * @param phone 전화(필수, 내선 번호 등 글자 그대로)
 * @param mail  메일. 없으면 null
 */
public record HelpContact(String name, String dept, String phone, String mail) {

    /** 응답 모양 — 없는 칸은 싣지 않는다. */
    public Map<String, Object> toMap() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        if (dept != null) m.put("dept", dept);
        m.put("phone", phone);
        if (mail != null) m.put("mail", mail);
        return m;
    }
}
