-- 기존 MES·APS 컬럼 타입을 기존 컬럼 관리(lgcColMng) 타입 파일로 뽑는다(2026-12-21).
-- llm-wiki 문서에 없는 테이블(백업·로그·시험 테이블 등)의 타입을 채울 때 쓴다. 읽기만 한다.
--   sqlplus -s <계정>@<기존 DB> @scripts/legacy-columns/legacy-column-types.sql
-- 결과 legacy-column-types.csv 를 화면 [타입 파일 올리기]에 올린다(출처 DB). llm-wiki 로 채운 타입은 DB 값으로 덮인다.
-- 대상 스키마는 아래 IN 목록. DBA_* 를 못 읽는 계정이면 ALL_* 로 바꾼다.
set markup csv on quote on
set pagesize 0 embedded on feedback off heading on termout off trimspool on

spool legacy-column-types.csv
SELECT C.OWNER, C.TABLE_NAME, C.COLUMN_NAME, C.DATA_TYPE,
       CASE WHEN C.CHAR_USED = 'C' THEN C.CHAR_LENGTH ELSE C.DATA_LENGTH END AS DATA_LENGTH,
       C.DATA_PRECISION, C.DATA_SCALE, C.NULLABLE, P.POSITION AS PK_SEQ, 'DB' AS TYPE_SRC
FROM   DBA_TAB_COLUMNS C
JOIN   DBA_TABLES T ON T.OWNER = C.OWNER AND T.TABLE_NAME = C.TABLE_NAME
LEFT   JOIN (SELECT K.OWNER, K.TABLE_NAME, K.COLUMN_NAME, K.POSITION
             FROM   DBA_CONS_COLUMNS K
             JOIN   DBA_CONSTRAINTS N ON N.OWNER = K.OWNER AND N.CONSTRAINT_NAME = K.CONSTRAINT_NAME
             WHERE  N.CONSTRAINT_TYPE = 'P') P
       ON P.OWNER = C.OWNER AND P.TABLE_NAME = C.TABLE_NAME AND P.COLUMN_NAME = C.COLUMN_NAME
WHERE  C.OWNER IN ('MESAPUSER', 'APSUSER')
ORDER  BY C.OWNER, C.TABLE_NAME, C.COLUMN_ID;
spool off
exit
