package com.dongkuk.dmes.mcm.help.service;

import com.dongkuk.dmes.mcm.entity.SecObj;
import com.dongkuk.dmes.mcm.help.load.HelpStore;
import com.dongkuk.dmes.mcm.help.model.HelpFolder;
import com.dongkuk.dmes.mcm.help.model.HelpType;
import com.dongkuk.dmes.mcm.menu.MenuCatalog;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * 기동이 끝나면 도움말 폴더 이름(OBJECT_ID)과 머리 정보 「화면」을 OBJECT(FORM_URL)와 한 번 대조한다(설계 §4.1).
 * 생성기는 DB 를 읽지 않아 여기서 본다. 경고만 남기고 문서는 그대로 쓴다.
 */
@Component
public class HelpScreenCheck {

    private static final Logger log = LoggerFactory.getLogger(HelpScreenCheck.class);

    private final HelpStore store;
    private final MenuCatalog menuCatalog;

    public HelpScreenCheck(HelpStore store, MenuCatalog menuCatalog) {
        this.store = store;
        this.menuCatalog = menuCatalog;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onReady() {
        try {
            for (String problem : problems()) log.warn("[helpDoc] {}", problem);
        } catch (RuntimeException e) {
            log.warn("[helpDoc] 도움말과 화면 목록을 대조하지 못했습니다 cause={}", e.toString());
        }
    }

    List<String> problems() {
        Map<String, SecObj> objects = menuCatalog.snapshot().objectsById();
        List<String> out = new ArrayList<>();
        for (HelpFolder f : store.library().folders()) {
            if (f.type() == HelpType.SCREEN) {
                checkScreen(f, objects.get(f.objectId()), out);
            } else {
                for (String id : f.flowScreens()) {
                    if (!objects.containsKey(id)) out.add("업무 흐름의 화면이 OBJECT 에 없습니다 ref=" + f.base() + " objectId=" + id);
                }
            }
        }
        return out;
    }

    private static void checkScreen(HelpFolder f, SecObj obj, List<String> out) {
        if (obj == null) {
            out.add("도움말 폴더의 OBJECT 가 없습니다 objectId=" + f.objectId());
            return;
        }
        if (f.pageId() == null || obj.getFormUrl() == null || obj.getFormUrl().isBlank()) return;
        String path = f.pageId().substring(f.pageId().indexOf(':') + 1);
        if (!path.equals(obj.getFormUrl().trim())) {
            out.add("도움말의 화면과 FORM_URL 이 다릅니다 objectId=" + f.objectId() + " 화면=" + f.pageId() + " formUrl=" + obj.getFormUrl().trim());
        }
    }
}
