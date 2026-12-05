package com.dongkuk.dmes.mcm.csa;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.csa.commMenuMng.dto.CommMenuMngSearchRequest;
import com.dongkuk.dmes.mcm.csa.commMenuMng.dto.CommMenuMngSearchUnplacedObjRequest;
import com.dongkuk.dmes.mcm.csa.commMenuMng.service.CommMenuMngService;
import com.dongkuk.dmes.mcm.entity.SecMenu;
import com.dongkuk.dmes.mcm.repository.SecMenuNativeRepository;
import com.dongkuk.dmes.mcm.repository.SecMenuRepository;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * commMenuMng 메뉴 셋 (2026-11-26) — 조회 조건 전달, 놓이지 않은 OBJECT 조회, 신규 행 MENU_ID 자동 부여, 저장 전후 FORM_URL 고정.
 * 저장소는 mock 이다. SQL 자체는 {@code oracheck.MenuTreeSqlOraTest}, OASIS 끝에서 끝은 mcm/api {@code CommMenuMngMenuSetOasisTest}.
 */
class CommMenuMngMenuSetTest {

    final SecMenuRepository menuRepo = mock(SecMenuRepository.class);
    final SecMenuNativeRepository nativeRepo = mock(SecMenuNativeRepository.class);
    final List<Object> events = new ArrayList<>();
    final CommMenuMngService service = new CommMenuMngService(menuRepo, nativeRepo, events::add);

    private static Map<String, Object> insertRow(String menuId, String objectId, String menuTp) {
        Map<String, Object> row = new HashMap<>();
        row.put("rowStatus", "inserted");
        row.put("MENU_ID", menuId);
        row.put("MENU_NM", "화면");
        row.put("OBJECT_ID", objectId);
        row.put("MENU_TP", menuTp);
        row.put("PARENT_MENU_ID", "csa");
        return row;
    }

    private List<String> savedMenuIds(int times) {
        ArgumentCaptor<SecMenu> saved = ArgumentCaptor.forClass(SecMenu.class);
        verify(menuRepo, times(times)).save(saved.capture());
        return saved.getAllValues().stream().map(SecMenu::getMenuId).toList();
    }

    @Test
    @DisplayName("search — cboMENUTP 를 저장소 5번째 인자로 넘긴다")
    void searchPassesMenuSet() {
        CommMenuMngSearchRequest req = new CommMenuMngSearchRequest();
        req.setCboMENUTP("MOBIL");
        req.setCboUSETP("Y");

        service.searchCmMenu(req);

        verify(nativeRepo).searchCmMenu(null, null, null, "Y", "MOBIL");
    }

    @Test
    @DisplayName("searchUnplacedObj — 셋·검색어를 넘기고 ds_unplacedObj 로 돌려준다")
    void searchUnplacedObj() {
        List<Map<String, Object>> rows = List.of(Map.of("OBJECT_ID", "commMenuMng"));
        when(nativeRepo.searchUnplacedObj("MOBIL", "comm", false)).thenReturn(rows);
        CommMenuMngSearchUnplacedObjRequest req = new CommMenuMngSearchUnplacedObjRequest();
        req.setCboMENUTP("MOBIL");
        req.setEdtOBJECTID("comm");

        Map<String, Object> out = service.searchUnplacedObj(req);

        assertThat(out).containsOnlyKeys("ds_unplacedObj").containsEntry("ds_unplacedObj", rows);
    }

    @Test
    @DisplayName("자동 MENU_ID — OBJECT_ID 가 비어 있으면 그것, 쓰이면 OBJECT_ID_MENU_TP (빈 셋은 WEB)")
    void autoMenuIdFromObjectThenSet() {
        when(menuRepo.findById(anyString())).thenReturn(Optional.empty());
        when(menuRepo.existsById("commMenuMng")).thenReturn(true);

        service.saveCmMenu(List.of(
                insertRow(null, "commUserMng", null),
                insertRow("", "commMenuMng", "MOBIL"),
                insertRow(" ", "commMenuMng", null)));

        assertThat(savedMenuIds(3)).containsExactly("commUserMng", "commMenuMng_MOBIL", "commMenuMng_WEB");
    }

    @Test
    @DisplayName("자동 MENU_ID — 같은 묶음에서 이미 쓴 값(명시 MENU_ID·앞 행 자동 값)과 겹치지 않는다")
    void autoMenuIdUniqueWithinBatch() {
        when(menuRepo.findById(anyString())).thenReturn(Optional.empty());

        service.saveCmMenu(List.of(
                insertRow(null, "commUserMng", "WEB"),
                insertRow(null, "commUserMng", "MOBIL"),
                insertRow("commObjMng", "x", "WEB"),
                insertRow(null, "commObjMng", "WEB")));

        assertThat(savedMenuIds(4)).containsExactly("commUserMng", "commUserMng_MOBIL", "commObjMng", "commObjMng_WEB");
    }

    @Test
    @DisplayName("자동 MENU_ID — 후보가 30자를 넘거나 번호가 바닥나면 직접 입력을 요구하며 거부, OBJECT 도 없으면 거부")
    void autoMenuIdRejects() {
        when(menuRepo.existsById(anyString())).thenReturn(true);
        assertThatThrownBy(() -> service.saveCmMenu(List.of(insertRow(null, "commMenuMng", "MOBIL"))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("commMenuMng_MOBIL")
                .hasMessageContaining("MENU_ID 를 직접 입력하세요");

        when(menuRepo.existsById(anyString())).thenReturn(false);
        String obj30 = "a".repeat(30);   // OBJECT_ID 자체는 30자라 쓸 수 있다
        when(menuRepo.findById(anyString())).thenReturn(Optional.empty());
        service.saveCmMenu(List.of(insertRow(null, obj30, "WEB")));
        assertThat(savedMenuIds(1)).containsExactly(obj30);

        String obj31 = "b".repeat(31);   // 31자 → 그대로도, _WEB 을 붙여도 30자를 넘는다
        assertThatThrownBy(() -> service.saveCmMenu(List.of(insertRow(null, obj31, "WEB"))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("30자");

        assertThatThrownBy(() -> service.saveCmMenu(List.of(insertRow(null, null, "WEB"))))
                .isInstanceOf(BusinessException.class).hasMessageContaining("OBJECT");
    }

    @Test
    @DisplayName("빈 MENU_ID 는 inserted 가 아니면 예전처럼 건너뛴다")
    void blankMenuIdSkippedForOtherStatuses() {
        Map<String, Object> upd = insertRow(null, "commMenuMng", "WEB");
        upd.put("rowStatus", "updated");
        Map<String, Object> del = insertRow("", "commMenuMng", "WEB");
        del.put("rowStatus", "D");

        service.saveCmMenu(List.of(upd, del));

        verify(menuRepo, never()).save(any());
        verify(menuRepo, never()).deleteById(any());
    }

    @Test
    @DisplayName("저장 전후로 FORM_URL 고정을 부르고, 그것만 바뀌어도 MENU 이벤트를 낸다")
    void backfillsFormUrlAroundSave() {
        when(nativeRepo.backfillObjectFormUrl()).thenReturn(1, 0);

        service.saveCmMenu(List.of());

        verify(nativeRepo, times(2)).backfillObjectFormUrl();
        assertThat(events).hasSize(1);
    }

    @Test
    @DisplayName("팝업·도구 위젯·화면 안 기능 OBJECT 를 메뉴에 넣는 저장(새 행·OBJECT 를 바꾼 행)은 거부하고 아무 행도 쓰지 않는다")
    void rejectsPopupWidgetAndSubObjects() {
        when(menuRepo.findById(anyString())).thenReturn(Optional.empty());
        when(nativeRepo.findObjectType("termRegPop")).thenReturn("POPUP");
        when(nativeRepo.findObjectType("ruleCalc")).thenReturn("WIDGET");
        when(nativeRepo.findObjectType("codeEdit")).thenReturn("SUB");
        when(nativeRepo.findObjectType("commUserMng")).thenReturn("SCREEN");

        assertThatThrownBy(() -> service.saveCmMenu(List.of(insertRow(null, "termRegPop", "WEB"))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("팝업·도구 위젯·화면 안 기능은 메뉴에 넣을 수 없습니다")
                .hasMessageContaining("(OBJECT_ID=termRegPop)");
        assertThatThrownBy(() -> service.saveCmMenu(List.of(insertRow("M1", "ruleCalc", "WEB"))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("팝업·도구 위젯·화면 안 기능은 메뉴에 넣을 수 없습니다");
        assertThatThrownBy(() -> service.saveCmMenu(List.of(insertRow("M3", "codeEdit", "WEB"))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("팝업·도구 위젯·화면 안 기능은 메뉴에 넣을 수 없습니다")
                .hasMessageContaining("(OBJECT_ID=codeEdit)");

        SecMenu existing = new SecMenu();
        existing.setMenuId("M2");
        existing.setObjectId("commUserMng");
        when(menuRepo.findById("M2")).thenReturn(Optional.of(existing));
        Map<String, Object> change = insertRow("M2", "termRegPop", "WEB");
        change.put("rowStatus", "updated");
        assertThatThrownBy(() -> service.saveCmMenu(List.of(change)))
                .as("OBJECT 를 팝업으로 바꾸는 수정").isInstanceOf(BusinessException.class);

        verify(menuRepo, never()).save(any());
    }

    @Test
    @DisplayName("메뉴 화면(SCREEN·빈 값) OBJECT 는 넣을 수 있고, 이미 팝업을 가리키던 옛 행은 OBJECT 를 그대로 두면 고칠 수 있다")
    void allowsWebObjectsAndUntouchedLegacyRows() {
        when(menuRepo.findById(anyString())).thenReturn(Optional.empty());
        when(nativeRepo.findObjectType("commUserMng")).thenReturn("SCREEN");
        when(nativeRepo.findObjectType("termRegPop")).thenReturn("POPUP");

        SecMenu legacy = new SecMenu();
        legacy.setMenuId("OLD");
        legacy.setObjectId("termRegPop");
        when(menuRepo.findById("OLD")).thenReturn(Optional.of(legacy));
        Map<String, Object> keep = insertRow("OLD", "termRegPop", "WEB");
        keep.put("rowStatus", "updated");

        service.saveCmMenu(List.of(insertRow(null, "commUserMng", "WEB"), insertRow(null, "noTypeObj", "WEB"), keep));

        assertThat(savedMenuIds(3)).containsExactly("commUserMng", "noTypeObj", "OLD");
    }

    // ── 2026-11-28 메뉴 셋 시안 D2·D7·D8 — 한 OBJECT 여러 곳 ──────────────────────────────

    @Test
    @DisplayName("D8 자동 MENU_ID — OBJECT_ID → OBJECT_ID_셋 → OBJECT_ID_셋_2, _3 (DB·같은 묶음 모두 피한다)")
    void autoMenuIdNumbersAfterSet() {
        when(menuRepo.findById(anyString())).thenReturn(Optional.empty());
        when(menuRepo.existsById("commMenuMng")).thenReturn(true);
        when(menuRepo.existsById("commMenuMng_WEB")).thenReturn(true);
        Map<String, Object> a = insertRow(null, "commMenuMng", "WEB");
        a.put("PARENT_MENU_ID", "F_A");
        Map<String, Object> b = insertRow(null, "commMenuMng", "WEB");
        b.put("PARENT_MENU_ID", "F_B");

        service.saveCmMenu(List.of(a, b));

        assertThat(savedMenuIds(2)).containsExactly("commMenuMng_WEB_2", "commMenuMng_WEB_3");
    }

    @Test
    @DisplayName("D8 자동 MENU_ID — 번호를 붙여 30자를 넘을 때만 직접 입력을 요구한다")
    void autoMenuIdNumberOver30Rejects() {
        String obj24 = "c".repeat(24);   // _WEB = 28자, _WEB_2 = 30자, _WEB_10 = 31자
        when(menuRepo.findById(anyString())).thenReturn(Optional.empty());
        when(menuRepo.existsById(anyString())).thenAnswer(inv -> {
            String id = inv.getArgument(0);
            return !id.equals(obj24 + "_WEB_2");
        });
        service.saveCmMenu(List.of(insertRow(null, obj24, "WEB")));
        assertThat(savedMenuIds(1)).containsExactly(obj24 + "_WEB_2");

        when(menuRepo.existsById(anyString())).thenReturn(true);
        assertThatThrownBy(() -> service.saveCmMenu(List.of(insertRow(null, obj24, "WEB"))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining(obj24 + "_WEB_10")
                .hasMessageContaining("30자")
                .hasMessageContaining("MENU_ID 를 직접 입력하세요");
    }

    @Test
    @DisplayName("D2 — 같은 셋·같은 폴더에 같은 OBJECT 가 DB 에 이미 있으면 「같은 폴더에 이 화면이 이미 있습니다」로 거부, 아무 행도 쓰지 않는다")
    void rejectsSameFolderDuplicateAgainstDb() {
        when(menuRepo.findById(anyString())).thenReturn(Optional.empty());
        when(nativeRepo.findMenuIdsAtPlace("WEB", "csa", "commUserMng")).thenReturn(List.of("commUserMng"));

        assertThatThrownBy(() -> service.saveCmMenu(List.of(insertRow(null, "commUserMng", null))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining(CommMenuMngService.DUPLICATE_PLACE_MESSAGE)
                .hasMessageContaining("같은 폴더에 이 화면이 이미 있습니다")
                .hasMessageContaining("OBJECT_ID=commUserMng");
        verify(menuRepo, never()).save(any());
    }

    @Test
    @DisplayName("D2 — 같은 묶음 안에서 같은 셋·폴더·OBJECT 두 행도 거부한다")
    void rejectsSameFolderDuplicateWithinBatch() {
        when(menuRepo.findById(anyString())).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.saveCmMenu(List.of(
                insertRow(null, "commUserMng", "MOBIL"), insertRow("X2", "commUserMng", "MOBIL"))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining(CommMenuMngService.DUPLICATE_PLACE_MESSAGE);
        verify(menuRepo, never()).save(any());
    }

    @Test
    @DisplayName("D2 — 다른 폴더·다른 셋은 놓을 수 있고, 같은 묶음에서 옮기거나 지운 행은 중복으로 세지 않는다")
    void allowsOtherFoldersSetsAndMovedRows() {
        when(menuRepo.findById(anyString())).thenReturn(Optional.empty());
        // 다른 폴더(F_B)에 이미 있고, 같은 폴더(csa)의 옛 행 OLD 는 이 묶음에서 지운다.
        when(nativeRepo.findMenuIdsAtPlace("WEB", "csa", "commUserMng")).thenReturn(List.of("OLD"));
        when(menuRepo.existsById("OLD")).thenReturn(true);
        Map<String, Object> del = insertRow("OLD", "commUserMng", "WEB");
        del.put("rowStatus", "deleted");

        service.saveCmMenu(List.of(del, insertRow("NEW1", "commUserMng", "WEB"), insertRow("NEW2", "commUserMng", "MOBIL")));

        assertThat(savedMenuIds(2)).containsExactly("NEW1", "NEW2");
        verify(menuRepo).deleteById("OLD");
    }

    @Test
    @DisplayName("D7 — chkPLACED=Y 면 이미 놓인 것도 보기를 저장소에 넘기고, 빈 값은 놓이지 않은 것만")
    void searchUnplacedObjIncludePlacedFlag() {
        CommMenuMngSearchUnplacedObjRequest req = new CommMenuMngSearchUnplacedObjRequest();
        req.setCboMENUTP("WEB");
        service.searchUnplacedObj(req);
        verify(nativeRepo).searchUnplacedObj("WEB", null, false);

        req.setChkPLACED("y");
        service.searchUnplacedObj(req);
        verify(nativeRepo).searchUnplacedObj(eq("WEB"), eq(null), eq(true));
    }

    private static Map<String, Object> deleteFldRow(String menuId) {
        Map<String, Object> row = new HashMap<>();
        row.put("nativeeditor_status", "deleted");
        row.put("MENU_ID", menuId);
        return row;
    }

    @Test
    @DisplayName("saveCmMenuFld — 화면 메뉴가 남은 폴더는 지우지 않고 거부한다")
    void deleteFolderWithScreenMenuRejected() {
        when(nativeRepo.countScreenMenusInFolder("grpA")).thenReturn(1L);
        assertThatThrownBy(() -> service.saveCmMenuFld(List.of(deleteFldRow("grpA"))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("폴더 안에 메뉴가 1개 있어 지울 수 없습니다");
        verify(nativeRepo, never()).deleteMenuFld(anyString());
    }

    @Test
    @DisplayName("saveCmMenuFld — 빈 폴더는 지운다")
    void deleteEmptyFolder() {
        when(nativeRepo.countScreenMenusInFolder("grpB")).thenReturn(0L);
        when(nativeRepo.deleteMenuFld("grpB")).thenReturn(1);
        service.saveCmMenuFld(List.of(deleteFldRow("grpB")));
        verify(nativeRepo).deleteMenuFld("grpB");
    }

    @Test
    @DisplayName("모듈 폴더(최상위) 바로 아래에는 새 메뉴를 두지 않는다 — 거부 문구로 아래 폴더를 고르게 한다(13d U, #17)")
    void insertUnderModuleFolderRejected() {
        when(menuRepo.findById(anyString())).thenReturn(Optional.empty());
        when(nativeRepo.isModuleFolder("csa")).thenReturn(true);

        assertThatThrownBy(() -> service.saveCmMenu(List.of(insertRow("unitMng", "unitMng", "WEB"))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining(CommMenuMngService.MODULE_FOLDER_MESSAGE);
        verify(menuRepo, never()).save(any());
    }

    @Test
    @DisplayName("메뉴의 상위 폴더를 모듈 폴더로 바꾸는 저장도 거부한다. 상위 폴더를 그대로 둔 옛 행은 다른 칸을 고칠 수 있다")
    void moveToModuleFolderRejectedButUnchangedParentAllowed() {
        SecMenu cur = new SecMenu();
        cur.setMenuId("unitMng");
        cur.setParentMenuId("dma");
        when(menuRepo.findById("unitMng")).thenReturn(Optional.of(cur));
        when(nativeRepo.isModuleFolder("mdm")).thenReturn(true);
        when(nativeRepo.isModuleFolder("dma")).thenReturn(false);
        Map<String, Object> move = insertRow("unitMng", "unitMng", "WEB");
        move.put("rowStatus", "updated");
        move.put("PARENT_MENU_ID", "mdm");

        assertThatThrownBy(() -> service.saveCmMenu(List.of(move)))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("모듈 폴더에는 메뉴를 바로 둘 수 없습니다");
        verify(menuRepo, never()).save(any());

        // 옛 행이 이미 모듈 폴더 아래에 있어도 상위 폴더를 바꾸지 않으면 막지 않는다.
        SecMenu old = new SecMenu();
        old.setMenuId("oldMng");
        old.setParentMenuId("mdm");
        when(menuRepo.findById("oldMng")).thenReturn(Optional.of(old));
        Map<String, Object> rename = insertRow("oldMng", null, "WEB");
        rename.put("rowStatus", "updated");
        rename.put("PARENT_MENU_ID", "mdm");
        service.saveCmMenu(List.of(rename));
        verify(menuRepo).save(any());
    }
}
