// 진행자 글이 "띄워"·"되돌려"인지 코드로 가른다(AI·전사 없이). 글은 음성으로도 들어오므로
// 공백·문장부호를 지우고 비교한다. 문장 전체가 맞을 때만이다 —
// "등록 팝업을 띄워줘", "지연 조건 빼고 띄워줘", "띄우지 마" 는 여기서 잡지 않는다.

const END = "(?:줘|줘요|주세요|줄래|봐|보자|라|요)?$";
const HEAD = "^(?:(?:그럼|이제|자|좋아|오케이))*";
const PREFIX = "(?:v|V|브이|버전)(?:버전)?";
const NUMBER = "(\\d+|일|이|삼|사|오|육|칠|팔|구|십|원|투|쓰리)";
// "브이 원", "버전 2번" 처럼 앞말이 있거나, "이 번"이 아닌 "2번"처럼 뒷말이 있어야 번호로 본다("이번"은 '지금 것').
const VERSION = `(?:${PREFIX}${NUMBER}(?:번(?:버전|시안)?)?|(?!이번)${NUMBER}(?:번(?:버전|시안)?|버전))`;
const FILLER = "(?:(?:이번|이거|이걸|이것|그거|그걸|지금|현재|이|그|시안|화면|버전|것|거|걸|바로|한번|좀|다시)(?:을|를|은|는|도)?)*";
// 기기 이름은 "고객" 앞에 올 때, 또는 "고객한테·화면에"처럼 조사가 붙은 뒤에만 건너뛴다("고객 휴대폰 화면 보여줘"는 띄우기가 아니다).
const DEVICE = "(?:(?:휴대폰|핸드폰|스마트폰|모바일|폰|앱|터치|키오스크|태블릿)(?:용)?)*";
const CUSTOMER = "(?:(?:고객(?:분|님|사)?|손님)(?:한테|에게|께|에|(?:화면|창|모니터)(?:에|으로)?)?)";
// 고객 화면은 "고객"(손님)이라고 말했을 때만 바꾼다. 그냥 "띄워줘"는 진행자가 자기 창을 열어 달라는 뜻일 수 있다.
const SHOW = "(?:띄워|띄우자|띄워드려)";
const BACK = "(?:다시)?(?:되돌려|되돌아가|돌려|돌아가)(?:놔|놓아)?";
const TO = "(?:으로|로)?";

const re = (body) => new RegExp(`${HEAD}${body}${END}`);
const BEFORE = `${FILLER}(?:${VERSION}(?:을|를)?)?${FILLER}`;
const PRE = `${BEFORE}${DEVICE}${BEFORE}`;
const TO_CUSTOMER = "(?:(?:고객(?:분|님|사)?|손님)(?:한테|에게|께|에|(?:화면|창|모니터)(?:에|으로)?))";
const publish = re(`${PRE}(?:${TO_CUSTOMER}${PRE}|${CUSTOMER}${BEFORE})(?:${SHOW}|보여|보여드려|올려|반영해)`);
const noCustomer = re(`${PRE}${SHOW}`);
const revert = re(`(?:다시)?(?:${VERSION}|(이전|아까|직전|앞|전)(?:버전|것|거|걸|시안|화면)?)${TO}${BACK}`);
// 버전을 말한 것 같은데 번호를 못 알아들은 경우 — 아무것도 바꾸지 않고 되묻는다.
const unclear = `(?:(?:${PREFIX}|이번).{0,6}?|.{1,4}?번(?:버전|시안)?)`;
const unclearRevert = re(`(?:다시)?${unclear}${TO}${BACK}`);
const unclearPublish = re(`(?:${CUSTOMER})?(?:${PREFIX}).{1,4}?(?:을|를)?${FILLER}(?:${CUSTOMER}${FILLER})?${SHOW}`);

const WORDS = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9, 십: 10, 원: 1, 투: 2, 쓰리: 3 };
const number = (...found) => {
  const word = found.find((w) => w !== undefined);
  return word === undefined ? null : (WORDS[word] ?? Number(word));
};

/** @returns { type: "publish"|"revert", version: number|null } | { type: "ask"|"confirm" } | null */
export function intentOf(text) {
  const line = String(text).replace(/[\s.,!?~…·'"“”‘’。、]+/g, "");
  let m = line.match(revert);
  if (m) return { type: "revert", version: number(m[1], m[2]) };
  m = line.match(publish);
  if (m) return { type: "publish", version: number(...m.slice(1)) };
  if (noCustomer.test(line)) return { type: "confirm" };
  return unclearRevert.test(line) || unclearPublish.test(line) ? { type: "ask" } : null;
}

const PHONE = "휴대폰|핸드폰|스마트폰|모바일|(?<!폰)폰(?!트)|앱|어플";
const KIOSK = "태블릿|키오스크|터치";
// 기기 이름 바로 뒤가 이러면 그 기기를 만들라는 말이 아니다
const NOT_A_SCREEN = /^(?:번호|열|칸|연동|해서|하면|하여|해야)/;
const REFUSED = /^(?:용)?(?:시안|화면|버전)?(?:은|는|을|를)?(?:말고|빼|지워|삭제|없애|필요없|만들지)/;
const MAKE = /^.{0,12}?(?:만들|그려|보여|구성|제작|짜|해줘|해주|해달|부탁|필요)|^(?:용|전용)?(?:시안|화면|버전|앱)+(?:도|은|는)?$/;

function devicesIn(text) {
  const line = String(text).replace(/[\s.,!?~…·'"“”‘’。、]+/g, "");
  return [...line.matchAll(new RegExp(`(${PHONE})|(${KIOSK})`, "g"))]
    .map((m) => ({ kind: m[2] ? "kiosk" : "phone", rest: line.slice(m.index + m[0].length) }))
    .filter(({ rest }) => !NOT_A_SCREEN.test(rest));
}

/** 휴대폰·터치 화면 이야기를 한 글인가("휴대폰 번호 열"은 아니다) */
export const mentionsDevice = (text) => devicesIn(text)[0]?.kind ?? null;

/** 만들어 달라고 한 기기들, 말한 순서대로("phone"|"kiosk"). "모바일은 빼줘" 는 아니다. */
export function devicesOf(text) {
  return [...new Set(devicesIn(text).filter(({ rest }) => !REFUSED.test(rest) && MAKE.test(rest)).map((d) => d.kind))];
}
export const deviceOf = (text) => devicesOf(text)[0] ?? null;

/** PC(사무실) 화면을 만들어 달라는 글인가 */
export const wantsPc = (text) => /(?:PC|pc|Pc|피시|피씨|컴퓨터|사무실)(?:용)?(?:시안|화면|버전)?(?:도|을|를)?(?!(?:은|는)?(?:빼|지워|말고)).{0,8}?(?:만들|그려|구성|제작|해줘|해주|부탁|필요)/.test(String(text).replace(/\s+/g, ""));

// "지금 만든 시안을 모바일로"처럼 지금 화면을 가리키는 말
const POINTED =
  "(?:(?:지금|현재|방금|이|그)(?:까지)?(?:만든|만들어진|만들었던|보이는|나온|있는|의)?(?:PC|pc|피시)?(?:시안|화면|거|것)|이거|이걸|그거|그걸|(?:PC|pc|피시)(?:용)?(?:시안|화면))(?:을|를|도|은|는|의)?(?:그대로)?(?:도)?";
const ANY = `(?:${PHONE}|${KIOSK})`;
const CONVERT = /(?:만들|그려|보여|구성|제작|해줘|해주|해달|부탁|옮|바꿔|바꾸|변환|전환)|로도?$/;

/** 지금 화면을 그 기기로 옮겨 달라는 글이면 "phone"|"kiosk" */
export function convertOf(text) {
  const line = String(text).replace(/[\s.,!?~…·'"“”‘’。、]+/g, "");
  if (/지마|지말/.test(line)) return null;
  const found = line.match(new RegExp(`${POINTED}(${ANY})`)) ?? line.match(new RegExp(`(${ANY})(?:용)?(?:버전)?(?:으로|로)${POINTED}`));
  if (!found) return null;
  const rest = line.slice(found.index + found[0].indexOf(found[1]) + found[1].length);
  if (NOT_A_SCREEN.test(rest) || REFUSED.test(rest) || !CONVERT.test(rest)) return null;
  return new RegExp(KIOSK).test(found[1]) ? "kiosk" : "phone";
}

// 무엇을 만들지 담기지 않은 낱말들("모바일 시안도 만들어줘")
/** 넣은 자료가 아니라 지금 회의의 전사를 읽으라는 말인가. "지난 회의 내용이야"·"회의 내용 붙여 넣었어"는 자료를 가리킨다. */
const PAST = /(?:지난|이전|기존|저번|예전|다른|앞선|전)\s*(?:번\s*)?$/;
const POINTS = /^\s*(?:은|는|이|가|을|를|도)?\s*(?:붙여|붙였|넣|복사|첨부|올려|올렸|이야|이에요|입니다|이거|이걸|임[ ,.]|야[ ,.]|야$)/;
export function readsTranscript(text) {
  const t = String(text);
  return [...t.matchAll(/회의\s*(?:내용|얘기|이야기|전사|발화)/g)].some((m) => !PAST.test(t.slice(0, m.index)) && !POINTS.test(t.slice(m.index + m[0].length)));
}

/**
 * "배차정보 화면 가져와"·"DMES 화면 불러와서 …" 처럼 이 PC 의 DMES 화면을 읽어 오라는 글인가. { name } 또는 null.
 * name 이 ""이면 DMES 창에 보이는 탭. "가져와·불러와·열어서" + 화면 이름, 또는 DMES 라는 말이 있어야 하고,
 * 휴대폰·고객·버전 같은 기존 명령 말이나 회의 자료·열·버튼 이름이면 아니다.
 */
const FETCH = /(가져와|가져오|불러와|불러오|열어서|열어)/;
const DMES_WORD = /dmes|디엠이에스/i;
const NOT_SCREEN = /고객|손님|휴대폰|핸드폰|스마트폰|모바일|터치|키오스크|태블릿|앱|버전|시안|v\d|브이|이전|아까|직전|회의|전사|발화|내용|자료|그림|요구|후보|팝업|(?:열|칸|버튼|조건|행|컬럼|표|폼)$/i;
export function dmesOf(text) {
  const t = String(text);
  const found = t.match(FETCH);
  if (!found) return null;
  const hasDmes = DMES_WORD.test(t);
  const before = t.slice(0, found.index);
  const name = before
    .replace(/dmes|디엠이에스/gi, " ")
    .replace(/(?:지금|현재|방금|열려\s*있는|떠\s*있는|보이는|있는)(?=\s|$)/g, " ")
    .replace(/(?:^|\s)(?:에서|의|이|그|저)(?=\s)/g, " ")
    .replace(/(?:^|\s)에서\s/g, " ")
    .replace(/(?:화면|탭)(?:을|를)?\s*$/, "")
    .replace(/\s*(?:화면|탭)(?:을|를)?(?=\s|$)/g, " ")
    .replace(/(?:을|를)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!name) return hasDmes ? { name: "" } : null;
  if (NOT_SCREEN.test(name)) return null;
  // DMES 라는 말이 없으면 "화면 이름 + 가져와" 꼴일 때만(열어서는 "화면"이 있어야 한다)
  if (!hasDmes && found[1].startsWith("열어") && !/화면/.test(before)) return null;
  return { name };
}

const PLAIN = /^(?:도|를|을|은|는|으로|로|용|전용|하나|또|더|좀|한번|이제|만들어|만들|해|그려|보여|줘|주세요|줄래|봐|요|부탁|형태|단말|시안|화면|버전)*$/;

/** 기기 이름과 "만들어 줘"뿐인 글이면 { kind, again }. again 은 "새로·다시" */
export function redoOf(text) {
  const kind = deviceOf(text);
  if (!kind) return null;
  const rest = String(text).replace(/[\s.,!?~…·'"“”‘’。、]+/g, "").replace(new RegExp(`${PHONE}|${KIOSK}`, "g"), "");
  const left = rest.replace(/새로|다시/g, "");
  return PLAIN.test(left) ? { kind, again: left !== rest } : null;
}
