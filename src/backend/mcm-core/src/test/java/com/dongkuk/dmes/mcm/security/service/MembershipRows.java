/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 시험용 상시 소속 줄 — SecUserMappingRepository mock 이 돌려줄 값
 */
package com.dongkuk.dmes.mcm.security.service;

import com.dongkuk.dmes.mcm.entity.SecUserMapping;

import java.util.Arrays;
import java.util.List;

public final class MembershipRows {

    private MembershipRows() {
    }

    /** 기간 없는(상시) 소속 줄. */
    public static List<SecUserMapping> permanent(String userId, String... roleGroupIds) {
        return Arrays.stream(roleGroupIds).map(g -> {
            SecUserMapping m = new SecUserMapping();
            m.setUserId(userId);
            m.setRoleGroupId(g);
            return m;
        }).toList();
    }
}
