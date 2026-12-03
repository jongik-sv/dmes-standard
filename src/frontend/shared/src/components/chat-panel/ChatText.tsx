"use client";

import { Fragment, memo, useMemo } from "react";
import { parseChatText, type ChatInline } from "./chat-text";

function Inline({ parts }: { parts: ChatInline[] }) {
  return parts.map((p, i) => {
    if (p.kind === "bold") return <strong key={i}>{p.text}</strong>;
    if (p.kind === "code") return <code key={i}>{p.text}</code>;
    return <Fragment key={i}>{p.text}</Fragment>;
  });
}

/** 채팅 답 글 — 굵게·목록·표·코드만 그린다. HTML·링크·그림은 글자로 보인다. */
export const ChatText = memo(function ChatText({ text }: { text: string }) {
  const blocks = useMemo(() => parseChatText(text), [text]);
  return (
    <div className="cm-chat-text">
      {blocks.map((b, i) => {
        if (b.kind === "pre") return <pre key={i}>{b.text}</pre>;
        if (b.kind === "table") {
          return (
            <div key={i} className="cm-chat-text__table">
              <table>
                <thead>
                  <tr>
                    {b.head.map((c, j) => (
                      <th key={j}>
                        <Inline parts={c} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((r, j) => (
                    <tr key={j}>
                      {r.map((c, k) => (
                        <td key={k}>
                          <Inline parts={c} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (b.kind !== "p") {
          const List = b.kind;
          return (
            <List key={i}>
              {b.items.map((it, j) => (
                <li key={j}>
                  <Inline parts={it} />
                </li>
              ))}
            </List>
          );
        }
        return (
          <p key={i}>
            {b.lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                <Inline parts={l} />
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
});
