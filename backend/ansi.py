"""VT100 / ANSI terminal screen-buffer emulator to HTML for Fastfetch previews.

Supports:
- Standard 16 ANSI colors (mapped to CSS variables so UI themes work live)
- 256-color palette (38;5;n / 48;5;n)
- 24-bit TrueColor RGB (38;2;r;g;b / 48;2;r;g;b)
- Bold, dim, italic, underline, strikethrough, reverse video
- Cursor movement CSI sequences (A, B, C, D, E, F, G, H, f, J, K, s, u)
- Clean stripping of OSC, APC (Kitty graphics), DCS, and private DEC modes
"""

from __future__ import annotations

import html
import unicodedata
from dataclasses import dataclass


@dataclass(frozen=True)
class CellStyle:
    fg: str | None = None
    bg: str | None = None
    bold: bool = False
    dim: bool = False
    italic: bool = False
    underline: bool = False
    strike: bool = False
    reverse: bool = False

    def to_css(self) -> str:
        fg = self.fg
        bg = self.bg
        if self.reverse:
            fg, bg = bg or "var(--term-bg)", fg or "var(--term-fg)"

        parts: list[str] = []
        if fg:
            parts.append(f"color:{fg}")
        if bg:
            parts.append(f"background:{bg}")
        if self.bold:
            parts.append("font-weight:700")
        if self.dim:
            parts.append("opacity:0.65")
        if self.italic:
            parts.append("font-style:italic")
        decor: list[str] = []
        if self.underline:
            decor.append("underline")
        if self.strike:
            decor.append("line-through")
        if decor:
            parts.append(f"text-decoration:{' '.join(decor)}")
        return ";".join(parts)


DEFAULT_STYLE = CellStyle()


def _color_256(idx: int) -> str:
    if 0 <= idx <= 15:
        return f"var(--ansi-{idx})"
    if 16 <= idx <= 231:
        idx -= 16
        r = (idx // 36) % 6
        g = (idx // 6) % 6
        b = idx % 6
        levels = (0, 95, 135, 175, 215, 255)
        return f"rgb({levels[r]},{levels[g]},{levels[b]})"
    if 232 <= idx <= 255:
        v = 8 + (idx - 232) * 10
        return f"rgb({v},{v},{v})"
    return "var(--term-fg)"


def _char_width(ch: str) -> int:
    code = ord(ch)
    if code < 32 or code == 127:
        return 0
    if unicodedata.combining(ch):
        return 0
    # Nerd Font / Private Use Area icons generally occupy 1 cell in monospace
    if 0xE000 <= code <= 0xF8FF or 0xF0000 <= code <= 0x10FFFD:
        return 1
    ea = unicodedata.east_asian_width(ch)
    return 2 if ea in ("W", "F") else 1


def _apply_sgr(style: CellStyle, params: list[int]) -> CellStyle:
    if not params:
        params = [0]

    fg = style.fg
    bg = style.bg
    bold = style.bold
    dim = style.dim
    italic = style.italic
    underline = style.underline
    strike = style.strike
    reverse = style.reverse

    i = 0
    n = len(params)
    while i < n:
        p = params[i]
        if p == 0:
            fg = bg = None
            bold = dim = italic = underline = strike = reverse = False
        elif p == 1:
            bold = True
        elif p == 2:
            dim = True
        elif p == 3:
            italic = True
        elif p == 4:
            underline = True
        elif p == 7:
            reverse = True
        elif p == 9:
            strike = True
        elif p == 21 or p == 22:
            bold = False
            dim = False
        elif p == 23:
            italic = False
        elif p == 24:
            underline = False
        elif p == 27:
            reverse = False
        elif p == 29:
            strike = False
        elif 30 <= p <= 37:
            fg = f"var(--ansi-{p - 30})"
        elif p == 39:
            fg = None
        elif 40 <= p <= 47:
            bg = f"var(--ansi-{p - 40})"
        elif p == 49:
            bg = None
        elif 90 <= p <= 97:
            fg = f"var(--ansi-{p - 90 + 8})"
        elif 100 <= p <= 107:
            bg = f"var(--ansi-{p - 100 + 8})"
        elif p in (38, 48):
            is_fg = p == 38
            if i + 1 < n and params[i + 1] == 5 and i + 2 < n:
                color = _color_256(params[i + 2])
                if is_fg:
                    fg = color
                else:
                    bg = color
                i += 2
            elif i + 1 < n and params[i + 1] == 2 and i + 4 < n:
                r = max(0, min(255, params[i + 2]))
                g = max(0, min(255, params[i + 3]))
                b = max(0, min(255, params[i + 4]))
                color = f"rgb({r},{g},{b})"
                if is_fg:
                    fg = color
                else:
                    bg = color
                i += 4
        i += 1

    return CellStyle(
        fg=fg,
        bg=bg,
        bold=bold,
        dim=dim,
        italic=italic,
        underline=underline,
        strike=strike,
        reverse=reverse,
    )


def ansi_to_html(raw: str, max_cols: int = 240, max_rows: int = 160) -> tuple[str, str]:
    """Emulate ANSI terminal output and return (html_output, plain_text)."""
    # Grid stored as dict[row, dict[col, (char, CellStyle)]]
    grid: dict[int, dict[int, tuple[str, CellStyle]]] = {}
    row = 0
    col = 0
    saved_pos = (0, 0)
    style = DEFAULT_STYLE

    def put_char(ch: str) -> None:
        nonlocal col
        w = _char_width(ch)
        if w == 0:
            # Combining char: attach to previous cell if possible
            if row in grid and (col - 1) in grid[row]:
                prev_ch, prev_st = grid[row][col - 1]
                grid[row][col - 1] = (prev_ch + ch, prev_st)
            return
        if col >= max_cols:
            return
        line = grid.setdefault(row, {})
        line[col] = (ch, style)
        if w == 2 and col + 1 < max_cols:
            line[col + 1] = ("", style)  # Wide-char continuation placeholder
        col += w

    i = 0
    n = len(raw)
    while i < n:
        ch = raw[i]

        if ch == "\x1b":
            if i + 1 >= n:
                break
            nxt = raw[i + 1]

            # CSI sequence: ESC [
            if nxt == "[":
                j = i + 2
                while j < n and not (0x40 <= ord(raw[j]) <= 0x7E):
                    j += 1
                if j >= n:
                    break
                cmd = raw[j]
                body = raw[i + 2 : j]
                i = j + 1

                # Strip private prefix (?, >, !, =)
                private = ""
                if body and body[0] in ("?", ">", "!", "="):
                    private = body[0]
                    body = body[1:]

                raw_parts = body.split(";") if body else []
                nums: list[int] = []
                for part in raw_parts:
                    if part.isdigit():
                        nums.append(int(part))
                    elif part == "":
                        nums.append(0)
                    else:
                        # Sub-parameters separated by ':' (e.g. 38:2::r:g:b)
                        sub = [int(x) for x in part.split(":") if x.isdigit()]
                        nums.extend(sub)

                if private:
                    continue

                if cmd == "m":
                    style = _apply_sgr(style, nums)
                elif cmd == "A":  # Cursor Up
                    row = max(0, row - (nums[0] if nums and nums[0] > 0 else 1))
                elif cmd == "B":  # Cursor Down
                    row = min(max_rows - 1, row + (nums[0] if nums and nums[0] > 0 else 1))
                elif cmd == "C":  # Cursor Forward
                    col = min(max_cols - 1, col + (nums[0] if nums and nums[0] > 0 else 1))
                elif cmd == "D":  # Cursor Back
                    col = max(0, col - (nums[0] if nums and nums[0] > 0 else 1))
                elif cmd == "E":  # Cursor Next Line
                    row = min(max_rows - 1, row + (nums[0] if nums and nums[0] > 0 else 1))
                    col = 0
                elif cmd == "F":  # Cursor Prev Line
                    row = max(0, row - (nums[0] if nums and nums[0] > 0 else 1))
                    col = 0
                elif cmd == "G":  # Cursor Horizontal Absolute (1-based)
                    col = max(0, min(max_cols - 1, (nums[0] if nums and nums[0] > 0 else 1) - 1))
                elif cmd in ("H", "f"):  # Cursor Position (1-based)
                    r_val = nums[0] if len(nums) >= 1 and nums[0] > 0 else 1
                    c_val = nums[1] if len(nums) >= 2 and nums[1] > 0 else 1
                    row = max(0, min(max_rows - 1, r_val - 1))
                    col = max(0, min(max_cols - 1, c_val - 1))
                elif cmd == "K":  # Erase in Line
                    mode = nums[0] if nums else 0
                    if row in grid:
                        if mode == 0:
                            grid[row] = {k: v for k, v in grid[row].items() if k < col}
                        elif mode == 1:
                            grid[row] = {k: v for k, v in grid[row].items() if k > col}
                        elif mode == 2:
                            grid[row] = {}
                elif cmd == "J":  # Erase in Display
                    mode = nums[0] if nums else 0
                    if mode == 2:
                        grid.clear()
                    elif mode == 0:
                        for r_idx in list(grid.keys()):
                            if r_idx > row:
                                del grid[r_idx]
                        if row in grid:
                            grid[row] = {k: v for k, v in grid[row].items() if k < col}
                elif cmd == "s":
                    saved_pos = (row, col)
                elif cmd == "u":
                    row, col = saved_pos
                continue

            # OSC (ESC ]), APC (ESC _ — Kitty graphics), DCS (ESC P), PM (ESC ^)
            if nxt in ("]", "_", "P", "^"):
                j = i + 2
                while j < n:
                    if raw[j] == "\x07":
                        j += 1
                        break
                    if raw[j] == "\x1b" and j + 1 < n and raw[j + 1] == "\\":
                        j += 2
                        break
                    j += 1
                i = j
                continue

            # Save/Restore cursor ESC 7 / ESC 8
            if nxt == "7":
                saved_pos = (row, col)
                i += 2
                continue
            if nxt == "8":
                row, col = saved_pos
                i += 2
                continue

            # Character set designation ESC ( X
            if nxt in ("(", ")", "*", "+"):
                i += 3
                continue

            # Other 2-byte ESC sequences
            i += 2
            continue

        if ch == "\r":
            col = 0
            i += 1
            continue

        if ch == "\n":
            row = min(max_rows - 1, row + 1)
            col = 0
            i += 1
            continue

        if ch == "\t":
            next_tab = ((col // 8) + 1) * 8
            col = min(max_cols - 1, next_tab)
            i += 1
            continue

        if ch == "\b":
            col = max(0, col - 1)
            i += 1
            continue

        if ord(ch) < 32:
            i += 1
            continue

        put_char(ch)
        i += 1

    if not grid:
        return "", ""

    max_row = max(grid.keys())
    # Trim trailing completely empty rows
    while max_row >= 0:
        line = grid.get(max_row, {})
        if any(c.strip() != "" or st.bg is not None for c, st in line.values()):
            break
        max_row -= 1

    if max_row < 0:
        return "", ""

    html_lines: list[str] = []
    plain_lines: list[str] = []

    for r in range(max_row + 1):
        line = grid.get(r, {})
        if not line:
            html_lines.append("")
            plain_lines.append("")
            continue

        max_c = max(line.keys())
        # Trim trailing default spaces
        while max_c >= 0:
            cell = line.get(max_c)
            if cell is None:
                max_c -= 1
                continue
            ch_val, st_val = cell
            if ch_val == " " and st_val.bg is None and not st_val.underline and not st_val.reverse:
                max_c -= 1
                continue
            break

        if max_c < 0:
            html_lines.append("")
            plain_lines.append("")
            continue

        spans: list[str] = []
        plain_chars: list[str] = []
        cur_style: CellStyle | None = None
        buf: list[str] = []

        def flush() -> None:
            if not buf:
                return
            text = html.escape("".join(buf))
            css = cur_style.to_css() if cur_style else ""
            if css:
                spans.append(f'<span style="{css}">{text}</span>')
            else:
                spans.append(text)
            buf.clear()

        for c in range(max_c + 1):
            cell = line.get(c)
            if cell is None:
                ch_val, st_val = " ", DEFAULT_STYLE
            else:
                ch_val, st_val = cell
                if ch_val == "":
                    # Second cell of a wide character
                    continue

            plain_chars.append(ch_val)
            if st_val != cur_style:
                flush()
                cur_style = st_val
            buf.append(ch_val)

        flush()
        html_lines.append("".join(spans))
        plain_lines.append("".join(plain_chars).rstrip())

    return "\n".join(html_lines), "\n".join(plain_lines)
