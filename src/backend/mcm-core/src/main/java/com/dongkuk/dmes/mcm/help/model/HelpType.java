package com.dongkuk.dmes.mcm.help.model;

import java.util.Locale;

/** 도움말 폴더 종류 — {@code help/screen}·{@code help/widget}·{@code help/flow}. */
public enum HelpType {
    SCREEN, WIDGET, FLOW;

    public String code() {
        return name().toLowerCase(Locale.ROOT);
    }
}
