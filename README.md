# 윤님

여러 브랜드의 의류 링크를 모아 보여주는 사이트.

- index.html: 배포용 사이트(단일 파일)
- design/: 디자인 프로토타입 파일

## 상품 데이터

상품은 운영자 모드(`yun-nim-admin`)에서 등록하고 구글 시트에 저장돼요.
이 사이트는 Apps Script 공개 주소(`index.html`의 `API`)에서 목록을 읽기만 해요.

## 회원 기능

구글 로그인과 마이페이지(찜, 최근 본 상품, 관심 브랜드, 사이즈)는 Supabase를 써요.

- `supabase/setup.sql`: 표와 권한 설정. Supabase의 SQL Editor에 붙여 넣고 실행해요.
- `index.html`의 `LOGIN_OPEN`: `false`면 방문자에게 로그인이 안 보여요. 주소 뒤에 `#login`을 붙여 연 브라우저에서만 시험할 수 있어요.
- `index.html`의 `TRIAL`: 시범 운영 안내를 보여줘요. `DOCS`(이용약관, 개인정보처리방침)에서 정하는 중인 내용을 채우고 검토한 뒤 `false`로 바꿔요.
- Secret key(service_role)와 데이터베이스 비밀번호는 이 저장소에 절대 올리지 않아요.

## 배포

Cloudflare가 `main`에 올라온 코드를 자동으로 배포해요. 설정은 `wrangler.jsonc`, 공개하지 않을 파일은 `.assetsignore`에 있어요.
