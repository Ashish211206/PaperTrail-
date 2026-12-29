"""Render a silent, captioned walkthrough from the app's real demo data.

Run npx tsx scripts/walkthrough-data.ts first. Requires Pillow, numpy,
opencv-python and imageio-ffmpeg. The illustration is labeled as a reconstruction.
"""
import json
import subprocess
import tempfile
from pathlib import Path
import cv2
import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
data = json.loads((ROOT / 'data/walkthrough-snapshot.json').read_text(encoding='utf-8'))
W, H, FPS, SECONDS = 1280, 720, 6, 16
BG, WHITE, INK, MUTED, GREEN, LINE = '#f5f7f5', '#ffffff', '#253632', '#68796e', '#176c58', '#dce6dd'
font_root = Path('C:/Windows/Fonts')
def font(size, bold=False, mono=False):
    name = 'consola.ttf' if mono else ('segoeuib.ttf' if bold else 'segoeui.ttf')
    try:
        return ImageFont.truetype(str(font_root / name), size)
    except OSError:
        return ImageFont.truetype('DejaVuSans.ttf', size)

def box(d, xy, fill=WHITE, outline=None, radius=12):
    d.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=1)
def txt(d, x, y, s, size=18, color=INK, bold=False, mono=False):
    d.text((x, y), str(s), font=font(size, bold, mono), fill=color)
def pill(d, x, y, s, color='#246b51', fill='#e4f2e8'):
    f = font(14, True)
    width = int(d.textlength(s, font=f)) + 22
    box(d, (x, y, x+width, y+27), fill, radius=13)
    txt(d, x+11, y+3, s, 14, color, True)
def shell(title, subtitle, nav='Order overview'):
    im = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 225, H), fill=WHITE)
    d.line((225, 0, 225, H), fill=LINE)
    box(d, (18, 24, 58, 64), GREEN, radius=11)
    txt(d, 29, 30, 'P', 24, WHITE, True)
    txt(d, 69, 24, 'PaperTrail', 23, '#173b30', True)
    txt(d, 69, 51, 'Operations workspace', 11, MUTED)
    txt(d, 22, 100, 'WORKSPACE', 12, MUTED, True)
    for i, item in enumerate(['Order overview', 'Priority queue', 'Customer tracking']):
        y = 130 + i*44
        if item == nav: box(d, (12, y, 213, y+39), '#e4f1ea', radius=8)
        txt(d, 27, y+8, item, 16, GREEN if item == nav else MUTED, item == nav)
    d.rectangle((226, 0, W, 59), fill=WHITE)
    d.line((226, 59, W, 59), fill=LINE)
    txt(d, 253, 19, 'Workspace  /  ' + nav, 15, MUTED)
    txt(d, 1090, 19, 'Operations team', 15, MUTED, True)
    txt(d, 254, 80, 'OPERATIONS', 12, GREEN, True)
    txt(d, 254, 99, title, 34, '#1d342b', True)
    txt(d, 254, 150, subtitle, 17, MUTED)
    return im, d
def status(d, x, y, urgency):
    labels = {'late': ('Late', '#a73e32', '#fbe9e5'), 'at-risk': ('At risk', '#906014', '#fff1d6'),
              'on-track': ('On track', '#246b51', '#e4f2e8'), 'delivered': ('Delivered', '#53657c', '#eaf0f5')}
    s, c, b = labels[urgency]
    pill(d, x, y, s, c, b)
def table(d, orders, top=225, ranked=False):
    box(d, (252, top, 1255, min(610, top+350)), WHITE, LINE)
    txt(d, 272, top+12, 'Today’s work list' if ranked else 'All orders', 21, INK, True)
    d.rectangle((253, top+49, 1254, top+78), fill='#f4f7f4')
    for x, label in [(274, 'ORDER'), (505, 'CURRENT STAGE'), (780, 'DUE DATE'), (1000, 'STATUS')]:
        txt(d, x, top+55, label, 12, MUTED, True)
    for i, o in enumerate(orders[:4]):
        y = top+79+i*61
        d.line((263, y+60, 1242, y+60), fill=LINE)
        txt(d, 274, y+6, o['reference'], 17, GREEN, True)
        txt(d, 274, y+29, data['services'][o['service']], 13, MUTED)
        txt(d, 505, y+13, data['stages'][o['stage']], 16)
        txt(d, 780, y+13, o['dueDate'], 16)
        status(d, 1000, y+10, o['urgency'])
def caption(im, heading, lines, idx):
    d = ImageDraw.Draw(im)
    d.rectangle((0, 621, W, H), fill='#173b30')
    txt(d, 24, 633, f'{idx+1:02d} / 12  ·  {heading}', 17, '#a9ddbd', True)
    txt(d, 24, 660, lines[0], 17, WHITE)
    txt(d, 24, 683, lines[1], 17, WHITE)
    txt(d, 975, 634, 'Illustrated walkthrough', 13, '#a9ddbd')
    return im

scenes = []
def add(im, title, a, b):
    scenes.append((caption(im, title, [a, b], len(scenes)), title))

im, d = shell('Order overview', 'Monitor document orders and spot delays early.')
open_orders = [o for o in data['orders'] if o['stage'] != 'DELIVERED']
counts = [('Open orders', len(open_orders)), ('Late', sum(o['urgency']=='late' for o in open_orders)),
          ('At risk', sum(o['urgency']=='at-risk' for o in open_orders)), ('On hold', sum(o['stage']=='ON_HOLD' for o in open_orders))]
for i, (label, value) in enumerate(counts):
    x = 253+i*251
    box(d, (x, 187, x+236, 289), WHITE, LINE)
    txt(d, x+15, 199, value, 31, GREEN, True)
    txt(d, x+15, 242, label, 16, INK, True)
table(d, data['orders'], 305)
add(im, 'Overview', 'PaperTrail brings the operations spreadsheet into one order list.',
    'The demo uses 11 January 2027 as today and a synthetic sample dataset.')

im, d = shell('Order overview', 'Monitor document orders and spot delays early.')
table(d, [o for o in data['orders'] if o['urgency']=='late'], 192)
add(im, 'Find delays', 'Late means the service target has passed and delivery is incomplete.',
    'The list can be filtered by stage, urgency or reference.')

im, d = shell('Order overview', 'Monitor document orders and spot delays early.')
table(d, [o for o in data['orders'] if o['urgency']=='at-risk'], 192)
add(im, 'Spot approaching targets', 'At risk includes orders due today or within two working days.',
    'Targets count weekdays from the first working day after receipt.')

ref = data['before']['reference']
im, d = shell('Order overview', 'Monitor document orders and spot delays early.')
table(d, data['orders'], 192)
box(d, (752, 70, 1260, 609), WHITE, LINE)
txt(d, 777, 89, 'ORDER DETAILS', 12, GREEN, True)
txt(d, 777, 111, ref, 28, INK, True)
txt(d, 777, 158, data['before']['service'], 17, MUTED)
for i, (s, label) in enumerate(data['stages'].items()):
    if s == 'ON_HOLD': continue
    y = 204+i*39
    pill(d, 777, y, str(i+1), GREEN, '#e4f2e8')
    txt(d, 825, y+2, label, 17)
txt(d, 777, 425, 'Update order', 19, INK, True)
txt(d, 777, 457, 'Your name', 15, MUTED)
box(d, (777, 484, 1228, 519), BG, LINE)
txt(d, 789, 489, 'Operations demo', 15)
pill(d, 777, 539, 'Advance to Issued', WHITE, GREEN)
add(im, 'Inspect an order', 'Open a reference to review its stage, dates and change history.',
    'An operator enters a name before advancing or placing an order on hold.')

im, d = shell('Order details', ref + ' · Hold confirmation')
box(d, (254, 200, 1245, 490), WHITE, LINE)
txt(d, 280, 225, 'Put on hold', 25, INK, True)
txt(d, 280, 275, 'Reason for hold', 16, MUTED)
box(d, (280, 305, 1000, 358), BG, LINE)
txt(d, 294, 318, data['held']['holdReason'], 18)
pill(d, 280, 385, 'Confirm hold', WHITE, GREEN)
txt(d, 280, 441, 'Previous stage  ·  ' + data['stages'][data['held']['heldFrom']], 16, MUTED)
add(im, 'Place a hold', 'A hold requires a reason and saves the stage that was left.',
    'Delivered orders cannot be held. The server enforces these rules.')

im, d = shell('Order history', ref + ' · Recorded changes')
box(d, (254, 200, 1245, 525), WHITE, LINE)
for i, h in enumerate(data['history']):
    y = 226+i*111
    txt(d, 280, y, h['detail'], 20, INK, True)
    txt(d, 280, y+34, h['actor'] + '  ·  ' + h['changedAt'], 15, MUTED)
    d.line((280, y+76, 1217, y+76), fill=LINE)
txt(d, 280, 468, 'Restored stage  ·  ' + data['stages'][data['resumed']['stage']], 17, GREEN, True)
add(im, 'Resume and audit', 'Removing the hold restores the saved stage.',
    'Each change records the action, actor and timestamp in SQLite.')

im, d = shell('Daily priority queue', 'The next 10 actionable orders, ranked for today.', 'Priority queue')
table(d, data['queue'], 192, True)
add(im, 'Choose ten orders', 'The queue ranks late, at-risk and on-track work in that order.',
    'Within each group it uses the earlier target or customer need date.')

im = Image.new('RGB', (W, H), '#f1f6f1'); d = ImageDraw.Draw(im)
txt(d, 510, 30, 'PaperTrail', 26, GREEN, True)
box(d, (380, 86, 900, 593), WHITE, LINE)
txt(d, 410, 113, 'CUSTOMER PORTAL', 13, GREEN, True)
txt(d, 410, 136, 'Track your order', 33, INK, True)
txt(d, 410, 189, 'Order reference', 15, MUTED)
box(d, (410, 213, 869, 249), BG, LINE)
txt(d, 422, 218, data['orders'][0]['reference'], 16)
txt(d, 410, 262, 'Email address', 15, MUTED)
box(d, (410, 286, 869, 322), BG, LINE)
txt(d, 422, 291, data['orders'][0]['email'], 16)
pill(d, 410, 338, 'Check status', WHITE, GREEN)
txt(d, 410, 393, 'Your document is in progress', 20, INK, True)
txt(d, 410, 430, 'The portal shows the stage and target date.', 15, MUTED)
txt(d, 410, 463, 'Internal notes and staff names stay private.', 15, MUTED)
add(im, 'Customer lookup', 'A reference and matching email return a limited status response.',
    'The portal does not expose hold reasons, staff names or order history.')

im, d = shell('Code walkthrough', 'The transition function keeps the rules in one place.')
box(d, (254, 195, 1250, 602), '#20352d', radius=12)
txt(d, 275, 208, 'server/domain.ts', 16, '#a9ddbd', True)
source = (ROOT / 'server/domain.ts').read_text(encoding='utf-8').splitlines()
start = next(i for i, line in enumerate(source) if line.startswith('export function transition'))
for i, line in enumerate(source[start:start+13]):
    content = f'{start+i+1:3}  {line}'
    size = 15
    while d.textlength(content, font=font(size, mono=True)) > 945 and size > 10:
        size -= 1
    txt(d, 275, 240+i*25, content, size, '#e7f2e9', mono=True)
add(im, 'Code worth reviewing', 'The transition function only permits advance, hold and resume.',
    'The store writes the stage and history together in a transaction.')

im, d = shell('Working-day rules', 'Date calculations use UTC calendar dates.')
box(d, (254, 198, 1245, 520), WHITE, LINE)
for i, (service, target) in enumerate([('Police certificate', 10), ('Apostille', 7), ('Fingerprinting', 3)]):
    y = 226+i*72
    txt(d, 280, y, service, 20, INK, True)
    txt(d, 600, y, str(target) + ' working days', 19, GREEN, True)
txt(d, 280, 455, 'Weekends are skipped. Public holidays are ignored.', 17, MUTED)
add(im, 'Date calculation', 'The target is calculated from receipt, with day one on the next weekday.',
    'Set PAPERTRAIL_TODAY to change the comparison date in one place.')

im, d = shell('Verification', 'Automated checks cover the most fragile rules.')
box(d, (254, 198, 1245, 520), WHITE, LINE)
for i, s in enumerate(['Working days and urgency boundaries', 'Stage transitions and hold reasons',
                       'SQLite persistence and history', 'HTTP validation and customer privacy', 'Daily queue ordering']):
    y = 219+i*52
    pill(d, 280, y, '✓')
    txt(d, 329, y+2, s, 19)
add(im, 'Verification', 'Run npm test for domain, database and HTTP checks.',
    'Run npm run build to type-check and create the production bundle.')

im, d = shell('PaperTrail', 'A focused workspace for document operations.')
box(d, (254, 200, 1245, 520), WHITE, LINE)
txt(d, 280, 229, 'Next questions for operations', 24, INK, True)
for i, s in enumerate(['How long does each order take to work on?', 'Which customer deadlines are hard commitments?',
                       'Who can unblock a held order?']):
    txt(d, 280, 290+i*49, '•  ' + s, 19, MUTED)
add(im, 'Next steps', 'The queue is a starting point. It does not estimate effort or staff capacity.',
    'Ask the operations lead about constraints before adding more automation.')

out = ROOT / 'walkthrough.mp4'
temporary = tempfile.TemporaryDirectory()
intermediate = Path(temporary.name) / 'frames.mp4'
writer = cv2.VideoWriter(str(intermediate), cv2.VideoWriter_fourcc(*'mp4v'), FPS, (W, H))
if not writer.isOpened(): raise RuntimeError('Could not open MP4 video encoder')
try:
    for scene_index, (im, _) in enumerate(scenes):
        frame = cv2.cvtColor(np.asarray(im), cv2.COLOR_RGB2BGR)
        for n in range(FPS*SECONDS):
            current = frame.copy()
            progress = int(W * (scene_index*FPS*SECONDS+n+1)/(len(scenes)*FPS*SECONDS))
            cv2.rectangle(current, (0, 716), (progress, 719), (134, 200, 159), -1)
            writer.write(current)
finally:
    writer.release()
try:
    subprocess.run([
        imageio_ffmpeg.get_ffmpeg_exe(), '-hide_banner', '-loglevel', 'error', '-y',
        '-i', str(intermediate), '-vf', 'fps=24,format=yuv420p',
        '-c:v', 'libx264', '-profile:v', 'main', '-level', '4.0',
        '-preset', 'medium', '-crf', '20', '-movflags', '+faststart', '-an', str(out)
    ], check=True)
finally:
    temporary.cleanup()
print(f'Wrote {out} ({len(scenes)*SECONDS} seconds)')
