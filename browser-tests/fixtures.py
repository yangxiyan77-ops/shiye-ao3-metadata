"""仅向隔离浏览器提供元数据 DOM，去掉脚本、表单、正文、图片和私有链接参数。"""
import json
import sys
from pathlib import Path

from bs4 import BeautifulSoup
from ao3meta.prefix import read_prefix
from ao3meta.pipeline import process


def guest_header(soup):
    # 只重建实际出现的页眉登录控件结构，不传递原表单、输入值或隐藏字段。
    login = soup.select_one('#header #login')
    if not login:
        return ""
    form = login.select_one('form[action*="/users/login"]')
    markup = ""
    if form:
        password = '<input type="password">' if form.select_one('input[type="password"]') else ""
        markup = f'<form action="/users/login">{password}</form>'
    return f'<div id="header"><div id="login">{markup}</div></div>'


def fixture(path):
    with path.open("rb") as f:
        soup = BeautifulSoup(read_prefix(f).decode("utf-8-sig"), "html.parser")
    container = soup.select_one("#preface, ol.work.index")
    if not container:
        return None
    download = container.get("id") == "preface"
    for node in container.select("style, img, iframe, video, audio, input, form, script, link, object, svg, .notes"):
        node.decompose()
    for tag in container.find_all(True):
        for k in list(tag.attrs):
            if k not in {"id","class","title","href","rel"}:
                del tag[k]
        if tag.has_attr("href"):
            tag["href"] = tag["href"].split("?")[0]
    html = str(container)
    if not download:
        html = guest_header(soup) + '<div id="main" class="works-index"><h2 class="heading">Works in test</h2>'+html+'</div>'
    return dict(html=html, kind="download" if download else "fandom",
                rows=[s.row.to_dict() for s in process([path]).snapshots])


inputs = [Path("shared/list.html")]
if len(sys.argv)>1:
    inputs += sorted(Path(sys.argv[1]).glob("*.html"))
print(json.dumps([item for p in inputs if (item:=fixture(p))]))
