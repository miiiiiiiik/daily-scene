# 하루 한 장면

제시어를 받아 짧은 장면을 쓰고 날짜별로 모아 두는 개인용 글쓰기 연습 웹앱입니다. 이 저장소에는 앱 코드와 기본 제시어만 있고, 쓴 글과 토큰은 들어가지 않습니다.

- `prompts.js` 기본 키워드와 첫 문장 (한 줄에 하나씩)
- `core.js` 형식 검사, 제시어 뽑기, 기기 간 합치기, 백업, GitHub 통신
- `app.js` 화면, 타이머, 저장 / `style.css` 모양
- 파일을 고쳐 올릴 때는 `index.html`의 `?v=` 숫자를 하나 올린다 (옛 파일과 섞이지 않게)
- `xl.js`, `xl.css` 엑셀 모드의 모양 (버튼 동작은 `app.js` 것을 그대로 씀)
- `tests/` 자동 테스트: `node tests/run.js` (Playwright 필요)

## 저장

- 글은 입력 즉시 브라우저(localStorage)에 저장되고, 연결해 두면 약 30초마다 **비공개** 데이터 저장소의 `data/연-월.json`에 올라갑니다. 내 인물과 설정은 `data/profile.json`에 있습니다.
- 두 기기에서 같은 글을 다르게 고치면 두 버전을 모두 남깁니다.
- 데이터 저장소가 공개 상태면 올리지 않습니다.
- 앱에서 지운 글도 데이터 저장소의 커밋 기록에는 남습니다.

## 토큰

데이터 저장소 하나만 고른 세분화된 토큰(fine-grained), 권한은 **Contents: Read and write**만 씁니다. 앱의 설정 화면에 입력하며 그 기기의 브라우저에만 저장됩니다. 노출됐다면 GitHub의 Settings → Developer settings → Personal access tokens에서 폐기하세요.
