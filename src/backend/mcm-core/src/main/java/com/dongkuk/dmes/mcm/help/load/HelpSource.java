package com.dongkuk.dmes.mcm.help.load;

import java.io.IOException;
import java.util.Map;

/** 도움말 파일을 읽는 곳. */
interface HelpSource {

    /** help/ 아래 경로 → 글. 읽지 못한 파일은 빼고 경고를 남긴다. */
    Map<String, String> read() throws IOException;

    /** 파일이 바뀌었는지 비교하는 값. 늘 같으면 다시 읽지 않는다. */
    Object version() throws IOException;
}
