# Ipgo Client 개발 지침

- 적용 범위: 이 저장소 전체
- 작업 시작 전 연결된 Issue의 목적과 완료 조건을 확인합니다.
- 한 Issue와 PR에는 하나의 작업 목적만 포함합니다.

## 개발 흐름

- 최신 `dev`에서 `feature/<issue-number>-<description>` 브랜치를 만듭니다.
- 구현과 검증 후 `dev` 대상 PR을 생성합니다.
- `dev` PR은 승인 수를 강제하지 않지만 미해결 리뷰 대화가 있으면 병합하지 않습니다.
- `main` 변경은 `dev → main` PR로만 진행합니다.
- `main`에 직접 push하거나 force push하지 않습니다.
- `main` PR은 작성자 외 팀원 1명의 승인을 받아야 합니다.

## Jira·GitHub·배포 자동화

- Jira는 작업명·담당자·기간·상태를, GitHub Issue는 상세 작업과 개발 논의를 기록합니다.
- Issue·PR 제목이나 branch에는 연결된 Jira 키를 포함합니다.
- `dev → main` PR 제목에는 운영 배포 후 완료할 Jira 키를 모두 포함합니다. 운영 배포 완료에 따른
  Jira·GitHub Issue 완료 처리는 현재 수동입니다.
- PR 자동 승인·자동 병합과 Jira 스프린트 자동 배정은 사용하지 않습니다.
- 미배정 AI 작업은 이석형, 미배정 서버 작업은 정무영을 기본 담당자로 검토합니다. 기존
  담당자가 있거나 양쪽 담당자가 다르면 자동으로 덮어쓰지 않습니다.
- 이 저장소의 GitHub Actions는 `dev` PR·push의 CI와 Jira 동기화만 실행하며 배포하지 않습니다.
- 화면 배포는 `IpgoITGO/ipgo-infra`의 `vercel/`이 승인된 Client SHA로 단일 Vercel 프로젝트에
  수행합니다(운영 주소 `https://ipgo.iwhya.kr`, `/api`는 같은 origin에서 Server 서비스로 연결).
- CI나 동기화 workflow를 바꾸면 [자동화 운영](docs/automation.md)과 관련 테스트를 함께 갱신합니다.

## 앞으로의 인프라 작업 위치

- AWS 서버·네트워크·DB 인스턴스·S3·SQS·DNS·접근 권한·Secret 리소스·백업·관측성과
  공통 운영 정책의 새 작업은 `IpgoITGO/ipgo-infra`에서 정의·구현·검증하고 운영 문서를 관리합니다.
- 이 저장소는 화면·브라우저 API 연결·프론트 환경 변수와 앱 내부 요청 전달 설정을 맡습니다.
  Vercel 프로젝트 설정·배포 조립은 Infra `vercel/`이 맡습니다. 예: `/api` 요청 연결은 Client, AWS DNS·네트워크 접근 설정은 Infra 작업입니다.
- 기능과 인프라 변경이 함께 필요하면 레포별 Issue·PR을 나눠 연결하고 선행 조건·적용 순서를
  명시합니다. 기존 작업에 새 인프라 요구가 생기면 그 부분부터 Infra 작업으로 분리합니다.
- 이 기준으로 완료·종료된 작업이나 과거 Issue·PR을 다시 열거나 기존 코드를 옮기지 않습니다.
  실제 배포·권한 변경·Secret 값 주입·비용 발생은 기존 승인 절차를 따릅니다.

## 작성과 검증

- 로컬 검사는 변경 범위로 선택한다. 자동화·검증 도구·문서만 바뀌면 `npm run verify:automation`을
  사용하고 앱·의존성·빌드 설정 변경이 있으면 기존 전체 검사를 따른다. 필수 PR 전체 CI는 유지한다.
- 같은 소스·검사 범위의 성공 원문은 재사용하되 변경·실패·환경 차이·누락 때만 사유와 함께 재검사한다.
  검증 보고서 한 개를 정본으로 두고 상태 기록은 결과/한계/링크만 남긴다. 지침·로그는 필요한 범위로
  한 번 조회하며 잘린 출력의 필요한 구간을 보완한다. 쓰기 직전/변경 후 fresh 검증은 생략하지 않는다.

- Issue와 PR은 쉬운 한국어로 작성하고 기술 용어는 자연스러운 영어 표기를 유지합니다.
- commit은 `type: short English summary` 형식을 사용합니다.
- PR에는 상세 변경, 충돌 위험도, 영향과 실제 검증 결과를 기록합니다.
- 모든 작업에서 README를 확인하고 동작·구조·실행 방법이 바뀌면 같은 PR에서 갱신합니다.
- 변경 범위에 맞는 검사를 실행하고 결과를 PR에 남깁니다.

## 안전

- 비밀값, 인증정보, 개인정보와 `.env` 내용을 출력하거나 commit하지 않습니다.
- 기존 사용자 변경과 현재 Issue에 무관한 변경을 섞지 않습니다.
- 외부 공개, 배포, 삭제와 복구하기 어려운 변경은 실행 전 대상과 영향을 확인합니다.

## 세부 문서

| 작업 | 문서 |
|---|---|
| branch·Issue·PR 흐름 | [작업 흐름](docs/rules/workflow.md) |
| 문장·commit·Markdown 형식 | [작성 규칙](docs/rules/conventions.md) |
| 비밀값·공유 파일·외부 영향 | [안전 규칙](docs/rules/safety.md) |
| Jira·GitHub 동기화와 CI | [자동화 운영](docs/automation.md) |
