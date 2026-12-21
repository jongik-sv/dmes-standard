package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

import java.util.List;
import java.util.Map;

/**
 * {@code lgcColMng} action={@code mapSaveBatch} 요청 — 맵핑 여러 건. 항목마다 {@code {lgcColIds, target, force}}({@code mapSave} 와 같은
 * 뜻)이다. 항목마다 따로 저장해 하나가 실패해도 나머지는 남는다.
 */
public class LgcColMapBatchRequest {

    private List<Map<String, Object>> items;

    public List<Map<String, Object>> getItems() { return items; }

    public void setItems(List<Map<String, Object>> v) { this.items = v; }
}
