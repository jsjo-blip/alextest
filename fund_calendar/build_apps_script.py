"""fund_calendar/index.html 로 Apps Script 웹앱용 Index.html 을 만든다.

    python fund_calendar/build_apps_script.py

결과물 fund_calendar/apps_script/Index.html 을 Apps Script 프로젝트의 Index.html 에 붙여 넣는다.
화면 코드는 index.html 하나만 고치고 이 스크립트로 다시 만든다.
"""
from pathlib import Path

HERE = Path(__file__).parent
DATA_LINE = "window.FUND_DATA = /*__FUND_DATA__*/null;"
VIEWPORT = '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'

PROVIDER = """window.FUND_DATA = null;
/* Apps Script 웹앱: google.script.run 으로 Code.gs 의 getMonths / getMonthData 를 부른다. */
window.FUND_PROVIDER = (() => {
  const call = (fn, ...args) => new Promise((resolve, reject) =>
    google.script.run.withSuccessHandler(resolve).withFailureHandler(reject)[fn](...args));
  const m = String(<?!= JSON.stringify(initialMonth) ?> || '');
  const initialMonth = /^\\d{4}$/.test(m) ? `20${m.slice(0, 2)}-${m.slice(2)}` : /^\\d{4}-\\d{2}$/.test(m) ? m : '';
  return {
    initialMonth,
    listMonths: () => call('getMonths'),
    loadMonth: (key, force) => call('getMonthData', key, !!force).then(s => JSON.parse(s)),
  };
})();"""


def main():
    src = (HERE / "index.html").read_text(encoding="utf-8")
    assert DATA_LINE in src and VIEWPORT in src
    out = src.replace(VIEWPORT, "").replace(DATA_LINE, PROVIDER)
    head = "<!DOCTYPE html>\n<html lang=\"ko\">\n<head>\n<base target=\"_top\">\n<meta charset=\"utf-8\">\n"
    # <title>…</style> 까지를 head 로, 나머지를 body 로 감싼다.
    cut = out.index("</style>") + len("</style>")
    html = head + out[:cut] + "\n</head>\n<body>\n" + out[cut:].lstrip() + "</body>\n</html>\n"
    target = HERE / "apps_script" / "Index.html"
    target.write_text(html, encoding="utf-8")
    print(f"wrote {target}")


if __name__ == "__main__":
    main()
