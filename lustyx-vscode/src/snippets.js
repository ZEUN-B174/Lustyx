'use strict';

/**
 * Lustyx (.lx) v0.1.3 Context-Aware Code Snippets (Pure JS)
 * Shared between VS Code (lustyx-vscode/) and Monaco (web playground).
 * Must NOT require Node-only or VS Code-only modules.
 */

const { tr } = require('../languageData');

const SNIPPETS = [
  {
    name: 'Foreplay Aftercare Block',
    prefix: 'foreplay',
    scope: 'topLevel',
    body: [
      'foreplay {',
      '    $0',
      '} aftercare',
    ].join('\n'),
    description: () => tr('Lustyx v0.1 메인 진입 블록 (foreplay ... aftercare)', 'Lustyx v0.1 main entry block (foreplay ... aftercare)'),
  },
  {
    name: 'Probe Deny Branch',
    prefix: 'probe-deny',
    scope: 'statement',
    body: [
      'probe ${1:condition} {',
      '    ${2}',
      '} deny {',
      '    $0',
      '}',
    ].join('\n'),
    description: () => tr('probe ... deny 조건 분기 블록', 'probe ... deny conditional branch'),
  },
  {
    name: 'Fantasy Switch',
    prefix: 'fantasy',
    scope: 'statement',
    body: [
      'fantasy ${1:subject} {',
      '    scene ${2:1} {',
      '        ${3}',
      '    }',
      '    deny {',
      '        $0',
      '    }',
      '}',
    ].join('\n'),
    description: () => tr('fantasy / scene / deny 값 매칭 분기', 'fantasy / scene / deny value match block'),
  },
  {
    name: 'Caress Indexed Loop',
    prefix: 'caress2',
    scope: 'statement',
    body: [
      'caress ${1:idx}, ${2:item} in ${3:items} {',
      '    $0',
      '}',
    ].join('\n'),
    description: () => tr('caress 인덱스/값 (또는 키/값) 쌍 반복문', 'caress index/value (or key/value) pair loop'),
  },
  {
    name: 'Arrow Lambda',
    prefixes: ['arrow', 'lambda'],
    scope: 'expression',
    body: '(${1:x}) -> ${0:x}',
    description: () => tr('화살표 익명 함수 (람다)', 'Arrow anonymous function (lambda)'),
  },
  {
    name: 'Beg Punish',
    prefix: 'beg-punish',
    scope: 'statement',
    body: [
      'beg {',
      '    ${1}',
      '} punish (${2:LustRuntimeError} as ${3:err}) {',
      '    $0',
      '}',
    ].join('\n'),
    description: () => tr('beg / punish 예외 처리 블록', 'beg / punish exception handling block'),
  },
  {
    name: 'Beg Punish Soothe',
    prefix: 'beg-punish-soothe',
    scope: 'statement',
    body: [
      'beg {',
      '    ${1}',
      '} punish (${2:err}) {',
      '    ${3}',
      '} soothe {',
      '    $0',
      '}',
    ].join('\n'),
    description: () => tr('beg / punish / soothe 예외 및 정리 블록', 'beg / punish / soothe exception and cleanup block'),
  },
  {
    name: 'Dom Role',
    prefix: 'dom-role',
    scope: 'declaration',
    body: [
      'dom role ${1:DomRole} {',
      '    exposed touch ${2:name}',
      '',
      '    pose init(${2:name}) {',
      '        self.${2:name} = ${2:name}',
      '    }',
      '',
      '    exposed pose ${3:act}() {',
      '        $0',
      '    }',
      '}',
    ].join('\n'),
    description: () => tr('상속 가능한 dom role 클래스 선언', 'Inheritable dominant role class declaration'),
  },
  {
    name: 'Role Subclass',
    prefix: 'role-sub',
    scope: 'declaration',
    body: [
      'role ${1:SubRole} sub ${2:DomRole} {',
      '    exposed touch ${3:extra} = ${4:dry}',
      '',
      '    obey exposed pose ${5:act}() {',
      '        climax master.${5:act}()',
      '    }',
      '}',
    ].join('\n'),
    description: () => tr('dom role을 상속받는 하위 role 선언', 'Subordinate role inheriting from a dom role'),
  },
  {
    name: 'Invite std/pleasure',
    prefix: 'invite-pleasure',
    scope: 'topLevel',
    body: 'invite "std/pleasure" as ${1:pleasure}',
    description: () => tr('std/pleasure 수학·난수 표준 모듈 임포트', 'Import std/pleasure math & random standard module'),
  },
  {
    name: 'Invite std/afterglow',
    prefix: 'invite-afterglow',
    scope: 'topLevel',
    body: 'invite "std/afterglow" as ${1:afterglow}',
    description: () => tr('std/afterglow 날짜·시간 표준 모듈 임포트', 'Import std/afterglow date & time standard module'),
  },
  {
    name: 'Invite std/pillowtalk',
    prefix: 'invite-pillowtalk',
    scope: 'topLevel',
    body: 'invite "std/pillowtalk" as ${1:pillowtalk}',
    description: () => tr('std/pillowtalk JSON 표준 모듈 임포트', 'Import std/pillowtalk JSON standard module'),
  },
  {
    name: 'Invite std/smut',
    prefix: 'invite-smut',
    scope: 'topLevel',
    body: 'invite "std/smut" as ${1:smut}',
    description: () => tr('std/smut 경량 UTF-8 텍스트 파일 입출력 모듈 임포트', 'Import std/smut lightweight UTF-8 text file I/O standard module'),
  },
  {
    name: 'Invite std/session',
    prefix: 'invite-session',
    scope: 'topLevel',
    body: 'invite "std/session" as ${1:session}',
    description: () => tr('std/session 런타임 한도·CLI 인자·환경변수 모듈 임포트', 'Import std/session runtime limits, CLI args & env standard module'),
  },
  {
    name: 'Cuffs Mutex',
    prefix: 'cuffs',
    scope: 'statement',
    body: [
      'touch ${1:lock} = cuffs()',
      '${1:lock}.tieup(2.0)',
      'beg {',
      '    $0',
      '} soothe {',
      '    ${1:lock}.untie()',
      '}',
    ].join('\n'),
    description: () => tr('cuffs() 뮤텍스 잠금 및 soothe 해제 패턴', 'cuffs() mutex lock with soothe unlock pattern'),
  },
  {
    name: 'Partner Worker',
    prefix: 'partner',
    scope: 'statement',
    body: [
      'touch ${1:w} = partner("${2:worker}", ${3:fn}, ${4:arg})',
      'touch ${5:res} = ${1:w}.finish()',
    ].join('\n'),
    description: () => tr('partner() 백그라운드 워커 실행', 'partner() background worker execution'),
  },
  {
    name: 'Orgy Pool',
    prefix: 'orgy',
    scope: 'statement',
    body: [
      'touch ${1:pool} = orgy(${2:2})',
      '${1:pool}.dispatch(${3:fn}, ${4:arg})',
      'touch ${5:results} = ${1:pool}.finish()',
    ].join('\n'),
    description: () => tr('orgy() 워커 스레드 풀 실행', 'orgy() worker thread pool execution'),
  },
];

module.exports = { SNIPPETS };
