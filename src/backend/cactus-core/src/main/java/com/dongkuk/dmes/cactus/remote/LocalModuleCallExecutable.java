package com.dongkuk.dmes.cactus.remote;

import com.dongkuk.oasis.context.ExecutableContext;
import com.dongkuk.oasis.execution.Executable;
import com.dongkuk.oasis.execution.ExecutionResult;

/** {@code module} 이 자기 모듈인 callActivity — 기존 실행기에 맡기고, 기존 실행기가 모르는 원격 호출 속성만 허용한다. */
final class LocalModuleCallExecutable implements Executable {

    private final Executable local;

    LocalModuleCallExecutable(Executable local) {
        this.local = local;
    }

    @Override
    public boolean canAcceptProperty(String propertyName) {
        return RemoteCallProperties.NAMES.contains(propertyName) || local.canAcceptProperty(propertyName);
    }

    @Override
    public ExecutionResult execute(ExecutableContext context) {
        return local.execute(context);
    }
}
