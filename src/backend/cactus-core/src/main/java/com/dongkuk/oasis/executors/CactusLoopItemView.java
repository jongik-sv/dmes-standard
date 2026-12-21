package com.dongkuk.oasis.executors;

import com.dongkuk.oasis.TypedObject;
import com.dongkuk.oasis.context.ExecutableContext;
import java.util.Map;

/**
 * 반복 실행(multiInstance) 중인 항목의 값을 보여 주는 cactus 쪽 다리 (2026-12-15, ADR 0004).
 *
 * <p>로컬 callActivity 는 반복 항목의 값을 하위 서비스 입력에 자동으로 넣는다({@code AbstractSubServiceCallTaskExecutable.createServiceInput}).
 * 원격 callActivity 도 같게 하려면 {@link IteratorUnpackedContext} 가 필요한데 package-private 이다. oasis 소스는 고치지 않으므로
 * {@code com.dongkuk.oasis.transaction.CactusTransactionWarehouseView} 와 같은 방식으로 같은 패키지 이름에 읽기 전용 클래스 하나만 둔다.
 * oasis 가 이름을 바꾸면 컴파일에서 깨진다.
 */
public final class CactusLoopItemView {

    private CactusLoopItemView() {
    }

    /** 반복 실행 중이면 항목의 값, 아니면 빈 Map. */
    public static Map<String, TypedObject> itemsOf(ExecutableContext context) {
        return context instanceof IteratorUnpackedContext loop ? loop.getUnpackedIterable() : Map.of();
    }
}
