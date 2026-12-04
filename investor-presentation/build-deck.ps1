# Builds the deck from the audit's real screenshots and result files, using the installed PowerPoint. Run from the repository:
#   powershell -ExecutionPolicy Bypass -File investor-presentation\build-deck.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$ev = Join-Path $root 'audit\evidence'
function Get-Json($p) { Get-Content -Raw -Encoding UTF8 (Join-Path $root $p) | ConvertFrom-Json }
$rb = Get-Json 'audit\03-testing\results-before.json'; $ra = Get-Json 'audit\03-testing\results-after.json'
$mb = Get-Json 'audit\05-performance\measurements-before.json'; $ma = Get-Json 'audit\05-performance\measurements-after.json'
$tb = (Get-Json 'audit\evidence\gameplay-before\timeline.json'); $ta = (Get-Json 'audit\evidence\gameplay-after\timeline.json')

function Get-Rgb([string]$h) { [int]("0x" + $h.Substring(4, 2) + $h.Substring(2, 2) + $h.Substring(0, 2)) }
$BG = Get-Rgb '0D1014'; $CARD = Get-Rgb '171C24'; $LINE = Get-Rgb '2C3442'; $INK = Get-Rgb 'E8EAEE'; $MUTED = Get-Rgb '98A2B3'; $AMBER = Get-Rgb 'FFB81C'; $GREEN = Get-Rgb '3DDC84'; $RED = Get-Rgb 'FF7B7B'; $GREY = Get-Rgb '5B6574'

$app = New-Object -ComObject PowerPoint.Application
$pres = $app.Presentations.Add(0)
$pres.PageSetup.SlideWidth = 960; $pres.PageSetup.SlideHeight = 540

function Add-Text($s, $x, $y, $w, $h, [string]$text, [single]$size = 14, [int]$color = $INK, [switch]$Bold, [int]$align = 1, [string]$font = 'Segoe UI') {
  $t = $s.Shapes.AddTextbox(1, $x, $y, $w, $h); $f = $t.TextFrame; $f.WordWrap = -1; $f.AutoSize = 0
  $f.MarginLeft = 0; $f.MarginRight = 0; $f.MarginTop = 0; $f.MarginBottom = 0
  $r = $f.TextRange; $r.Text = $text; $r.Font.Name = $font; $r.Font.Size = $size; $r.Font.Color.RGB = $color; $r.Font.Bold = [int][bool]$Bold; $r.ParagraphFormat.Alignment = $align
  return $t
}
function Add-Box($s, $x, $y, $w, $h, $fill = $CARD, $border = $LINE, $shape = 5) {
  $b = $s.Shapes.AddShape($shape, $x, $y, $w, $h); $b.Fill.Solid(); $b.Fill.ForeColor.RGB = $fill
  if ($border -eq $null) { $b.Line.Visible = 0 } else { $b.Line.ForeColor.RGB = $border; $b.Line.Weight = 1 }
  if ($shape -eq 5) { $b.Adjustments.Item(1) = [single]([Math]::Min(0.5, 8 / [Math]::Min($w, $h))) }
  $b.Shadow.Visible = 0; return $b
}
function Add-Shot($s, $file, $x, $y, $w, $alt, $border = $LINE) {
  Add-Type -AssemblyName System.Drawing
  $path = Join-Path $ev $file; $img = [System.Drawing.Image]::FromFile($path); $h = $w * $img.Height / $img.Width; $img.Dispose()
  $p = $s.Shapes.AddPicture($path, 0, -1, $x, $y, $w, $h); $p.Line.Visible = -1; $p.Line.ForeColor.RGB = $border; $p.Line.Weight = 1; $p.AlternativeText = $alt
  return $h
}
function Add-Logo($s, $x, $y, $k) {
  $i = 0; foreach ($c in 'I', 'C', 'A', 'O') {
    $b = Add-Box $s ($x + $i * 46 * $k) $y (40 * $k) (48 * $k) (Get-Rgb '222834') $null
    $r = $b.TextFrame.TextRange; $r.Text = $c; $r.Font.Name = 'Consolas'; $r.Font.Bold = -1; $r.Font.Size = 32 * $k; $r.Font.Color.RGB = $AMBER
    $b.TextFrame.MarginLeft = 0; $b.TextFrame.MarginRight = 0; $b.TextFrame.WordWrap = 0; $i++ }
  $null = Add-Text $s ($x + 186 * $k) ($y + 1 * $k) (90 * $k) (48 * $k) 'dle' (32 * $k) $INK -Bold
}
function Add-Slide($kicker, $title, $note) {
  $s = $pres.Slides.Add($pres.Slides.Count + 1, 12); $s.FollowMasterBackground = 0; $s.Background.Fill.Solid(); $s.Background.Fill.ForeColor.RGB = $BG
  if ($kicker) {
    $null = Add-Text $s 40 26 700 16 $kicker.ToUpper() 11 $AMBER -Bold
    $null = Add-Text $s 40 44 880 38 $title 27 $INK -Bold
    Add-Logo $s 842 22 0.34
    $null = Add-Text $s 880 514 40 14 ([string]$pres.Slides.Count) 9 $MUTED -align 3
  }
  if ($note) { $null = Add-Text $s 40 512 820 18 $note 9 $MUTED }
  return $s
}
function Add-Point($s, $x, $y, $w, $head, $body, $mark = $AMBER) {
  $null = Add-Box $s $x ($y + 3) 4 34 $mark $null 1
  $null = Add-Text $s ($x + 14) $y ($w - 14) 18 $head 14 $INK -Bold
  $null = Add-Text $s ($x + 14) ($y + 20) ($w - 14) 36 $body 11 $MUTED
}
function Add-Tag($s, $x, $y, $label, $color) {
  $b = Add-Box $s $x $y 62 18 $color $null
  $r = $b.TextFrame.TextRange; $r.Text = $label; $r.Font.Name = 'Segoe UI'; $r.Font.Size = 9; $r.Font.Bold = -1; $r.Font.Color.RGB = $BG
  $b.TextFrame.MarginTop = 0; $b.TextFrame.MarginBottom = 0
}
function Get-Pass($res, $pattern) { $set = @($res.results | Where-Object { $_.id -match $pattern }); return @(@($set | Where-Object { $_.status -eq 'pass' }).Count, $set.Count) }
function Get-Mb($b) { '{0:N1} MB' -f ($b / 1e6) }

# 1 cover
$s = Add-Slide $null $null $null
Add-Logo $s 48 118 1.05
$null = Add-Text $s 48 196 330 80 'Product Quality & Multiplayer Experience' 28 $INK -Bold
$null = Add-Text $s 48 292 320 40 'Comprehensive product review and improvement initiative' 13 $MUTED
$null = Add-Text $s 48 440 320 40 'December 2026. Every screenshot is a real capture of the game.' 11 $MUTED
$null = Add-Shot $s 'after\09-round-host.jpg' 400 94 530 'A live duel round in the updated game' $AMBER

# 2 overview
$s = Add-Slide 'Product overview' 'Name the airport from the sky, against friends' 'ICAOdle: a daily airport puzzle, practice formats and a live duel for 2 to 5 players. Imagery by Google Maps.'
$x = 40; foreach ($c in @(@('after\01-landing-desktop.jpg', 'Play the daily, practise, or start a duel'), @('after\06-lobby-ready-host.jpg', 'Share a 4-letter code; trivia while you wait'), @('after\16-round-reveal.jpg', 'Race to name it: faster answers score more'))) {
  $h = Add-Shot $s $c[0] $x 104 285 $c[1]; $null = Add-Text $s $x (112 + $h) 285 34 $c[1] 12 $INK -Bold; $x += 297 }
Add-Point $s 40 350 285 'The player' 'Aviation and geography fans who want a quick, competitive puzzle.'
Add-Point $s 337 350 285 'A duel' 'Five rounds of up to 60 seconds. Clues appear as the clock runs.'
Add-Point $s 634 350 285 'No install, no account' 'A browser, a name and a code. Computers only today.'

# 3 original
$s = Add-Slide 'The original experience' 'A working duel with a strong identity' ("Captured from the version saved before this work. Scripted two-browser run: lobby created in {0:N1} s, joined in {1:N1} s." -f ($tb.timing.createLobbyMs / 1000), ($tb.timing.joinMs / 1000))
$i = 0; foreach ($c in @(@('before\01-landing-desktop.jpg', '1. Menu'), @('before\06-lobby-ready-host.jpg', '2. Lobby and trivia'), @('before\09-round-host.jpg', '3. Round: clue map runs off screen'), @('before\17-final-standings-host.jpg', '4. Podium and rematch'))) {
  $x = 40 + ($i % 2) * 300; $y = 98 + [Math]::Floor($i / 2) * 204
  $null = Add-Shot $s $c[0] $x $y 280 $c[1]; $null = Add-Text $s $x ($y + 178) 280 16 $c[1] 11 $MUTED; $i++ }
$null = Add-Text $s 660 100 260 20 'The flow' 15 $AMBER -Bold
$y = 130; foreach ($t in 'Start a lobby, pick a name', 'Friend joins by code or link', 'Host presses Start', '3 second countdown', 'Five rounds, guesses seen live', 'Podium, then rematch') {
  $null = Add-Box $s 660 $y 260 44; $null = Add-Text $s 674 ($y + 13) 236 20 $t 12 $INK; $y += 54 }

# 4 assessment
$s = Add-Slide 'Product assessment' '29 findings: 11 fixed, 18 documented for next' 'Findings from code and security review plus browser playtests. Severity definitions and every finding: audit/02-code-review.'
$null = Add-Text $s 40 100 500 18 'Findings by severity' 14 $INK -Bold
$rows = @(@('Critical', 0, 0), @('High', 5, 1), @('Medium', 4, 4), @('Low', 2, 9), @('Info', 0, 4)); $y = 134
foreach ($r in $rows) {
  $null = Add-Text $s 40 ($y + 5) 80 18 $r[0] 12 $MUTED
  $w1 = $r[1] * 30; $w2 = $r[2] * 30
  if ($w1) { $null = Add-Box $s 126 $y $w1 28 $GREEN $null 1 }
  if ($w2) { $null = Add-Box $s (126 + $w1) $y $w2 28 $GREY $null 1 }
  $null = Add-Text $s (134 + $w1 + $w2) ($y + 5) 120 18 ("{0} fixed, {1} open" -f $r[1], $r[2]) 11 $INK
  $y += 44 }
Add-Tag $s 126 366 'FIXED' $GREEN; Add-Tag $s 196 366 'OPEN' $GREY
$null = Add-Text $s 580 100 340 18 'Defects that hurt players' 14 $INK -Bold
$y = 130; foreach ($d in @(@('No duel over plain http on a local network', 'The setup the README describes failed with "bad request".'), @('A slow reply could erase your guess', 'Old server replies redrew over newer ones.'), @('One hung request froze the game', 'Check-ins stopped for good.'), @('Shared networks were locked out', '3 full lobbies on one address: 505 of 1,290 check-ins refused.'), @('Solo misses invisible in narrow windows', 'A guess was spent with nothing on screen.'))) {
  Add-Point $s 580 $y 340 $d[0] $d[1] $RED; $y += 60 }
$null = Add-Text $s 40 420 500 60 'Improvement opportunities, not defects: phone support, a lobby ready state, clearer sabotage wording, screen-reader support for airport search.' 12 $MUTED

# 5 reliability
$s = Add-Slide 'Multiplayer reliability' 'The server decides; the screen now keeps up honestly' 'Each item below has a browser or request-level playtest that failed on the original and passed after the change.'
$boxes = @(@(40, 'Player browser', 'Draws the duel, sends intentions'), @(360, 'Check-in every 0.7 s', 'Plain HTTPS requests, no sockets'), @(680, 'Server', 'Owns timer, answers, scores, seats'))
foreach ($b in $boxes) { $null = Add-Box $s $b[0] 104 240 64; $null = Add-Text $s ($b[0] + 14) 116 212 20 $b[1] 14 $INK -Bold -align 2; $null = Add-Text $s ($b[0] + 14) 140 212 18 $b[2] 11 $MUTED -align 2 }
foreach ($ax in 290, 610) { $a = $s.Shapes.AddShape(37, $ax, 127, 60, 18); $a.Fill.ForeColor.RGB = $AMBER; $a.Line.Visible = 0 }
$y = 192; foreach ($f in @(@('Late replies', 'Could roll the screen back', 'Numbered; older ones ignored'), @('Hung request', 'Game froze', 'Given up after 8 s, loop continues'), @('Lost network', 'Screen looked live', '"Connection lost. Reconnecting"'), @('Shared address', 'Players refused', 'Seated players limited per seat'), @('Local network play', 'Could not create a duel', 'Works over plain http'), @('Rematch alone', 'Button offered, then failed', 'Disabled, shows the code'))) {
  $null = Add-Box $s 40 $y 880 44; $null = Add-Text $s 56 ($y + 13) 200 20 $f[0] 13 $INK -Bold
  Add-Tag $s 270 ($y + 13) 'BEFORE' $RED; $null = Add-Text $s 342 ($y + 14) 230 18 $f[1] 11 $MUTED
  Add-Tag $s 590 ($y + 13) 'AFTER' $GREEN; $null = Add-Text $s 662 ($y + 14) 248 18 $f[2] 11 $INK; $y += 50 }

# 6 UI transformation
$s = Add-Slide 'UI / UX transformation' 'Photo, answer and clue map on one screen' 'Same scripted step, same 1280 x 800 window. Airports are random, so the imagery differs.'
Add-Tag $s 40 98 'BEFORE' $RED; Add-Tag $s 488 98 'AFTER' $GREEN
$null = Add-Shot $s 'before\09-round-host.jpg' 40 122 432 'Before: the clue map is cut off below the answer box' $RED
$null = Add-Shot $s 'after\09-round-host.jpg' 488 122 432 'After: the whole clue map is visible' $GREEN
Add-Point $s 40 412 285 'Less header, more game' 'The logo shrinks during a duel.'
Add-Point $s 337 412 285 'No scrolling mid-round' 'Clue map bottom: 946 px before, inside the 800 px window after.'
Add-Point $s 634 412 285 'Same layout and identity' 'Three columns, dark theme and amber kept.'

# 7 gameplay transformation
$s = Add-Slide 'Gameplay transformation' 'Feedback where the player is looking' ("Interactions in the scripted match are unchanged (host {0}, guest {1}): the gain is clarity, not fewer steps." -f $ta.interactions.host, $ta.interactions.guest)
Add-Tag $s 40 98 'BEFORE' $RED; Add-Tag $s 488 98 'AFTER' $GREEN
$null = Add-Shot $s 'before\11-wrong-answer-own.jpg' 40 122 300 'Before: a miss shows only in small text at the left' $RED
$null = Add-Shot $s 'after\11-wrong-answer-own.jpg' 488 122 300 'After: the miss is explained under the answer box and the arrow is visible' $GREEN
$null = Add-Shot $s 'before\06-lobby-ready-host.jpg' 40 318 280 'Before: lobby with an empty clock bar and zero scores' $RED
$null = Add-Shot $s 'after\06-lobby-ready-host.jpg' 488 318 280 'After: a quieter lobby' $GREEN
$null = Add-Text $s 348 150 124 120 'A miss in small type, far from the answer box' 11 $MUTED
$null = Add-Text $s 796 150 124 120 'The miss in words under the answer box, plus the arrow on the map' 11 $INK
$null = Add-Text $s 330 350 140 100 'Lobby: empty clock bar and 0 pts' 11 $MUTED
$null = Add-Text $s 778 350 142 100 'Lobby: only who is here, the code and Start' 11 $INK

# 8 engineering
$s = Add-Slide 'Engineering improvements' 'Safer limits, lighter sound, more tests' 'Measured on one Windows machine against a local server with headless Edge. Medians; no real network. Details: audit/05-performance.'
$saved = 1 - $ma.soundBytesDownloaded / $mb.soundBytesDownloaded
$cards = @(@(('{0:P0}' -f $saved), 'less sound data', ("{0} to {1}, same audio, bit for bit" -f (Get-Mb $mb.soundBytesDownloaded), (Get-Mb $ma.soundBytesDownloaded))), @(('{0:N1} ms' -f $ma.files.'/style.css'.medianMs), 'stylesheet server time', ("was {0:N1} ms: compressed once, then reused" -f $mb.files.'/style.css'.medianMs)), @('48', 'automated tests', 'was 44; plus 54 new browser and request playtests'))
$x = 40; foreach ($c in $cards) { $null = Add-Box $s $x 104 285 128; $null = Add-Text $s ($x + 18) 116 250 48 $c[0] 36 $AMBER -Bold; $null = Add-Text $s ($x + 18) 168 250 18 $c[1] 13 $INK -Bold; $null = Add-Text $s ($x + 18) 192 252 32 $c[2] 11 $MUTED; $x += 297 }
$null = Add-Text $s 40 258 600 18 'Rate limiting, redesigned' 14 $INK -Bold
$null = Add-Box $s 40 290 190 70; $null = Add-Text $s 52 312 166 30 'Duel request' 14 $INK -Bold -align 2
$a = $s.Shapes.AddShape(33, 242, 316, 50, 18); $a.Fill.ForeColor.RGB = $AMBER; $a.Line.Visible = 0
$null = Add-Box $s 304 282 280 40; $null = Add-Text $s 316 293 258 18 'Seated player: 300 a minute per seat' 12 $INK
$null = Add-Box $s 304 332 280 40; $null = Add-Text $s 316 343 258 18 'Anyone else: 800 a minute per address' 12 $INK
Add-Point $s 620 282 300 'Opt-in trusted proxy' 'Fixes a shared limit behind Docker. Off until the owner approves.' $AMBER
Add-Point $s 40 400 285 'Not changed on purpose' 'No framework, database or socket rewrite.'
Add-Point $s 337 400 285 'No improvement claimed' ("Menu load stayed about {0:N0} KB and round CPU was not reduced." -f ($ma.menuLoad.bytes / 1000))
Add-Point $s 634 400 285 'No new dependencies' 'Still one runtime package.'

# 9 testing
$s = Add-Slide 'Testing and validation' ("Playtests: {0} of {1} passed before, {2} of {3} after" -f $rb.passed, $rb.total, $ra.passed, $ra.total) ("Real, isolated Microsoft Edge sessions ({0}, headless) and direct requests, on one machine. Not tested: other browsers, real phones, production, load." -f $ra.browser)
$null = Add-Text $s 40 100 200 16 'Scenario group' 11 $MUTED; $null = Add-Text $s 240 100 90 16 'Before' 11 $MUTED; $null = Add-Text $s 330 100 90 16 'After' 11 $MUTED
$y = 124; foreach ($g in @(@('Lobby', '^L'), @('Gameplay', '^G([01]\d|20)$'), @('Security', '^G2[1-4]$'), @('Completion', '^C'), @('Concurrency', '^M'), @('Devices and access', '^I'))) {
  $p = Get-Pass $rb $g[1]; $q = Get-Pass $ra $g[1]; $null = Add-Box $s 40 $y 380 38
  $null = Add-Text $s 54 ($y + 10) 180 18 $g[0] 13 $INK; $null = Add-Text $s 240 ($y + 10) 80 18 ("{0}/{1}" -f $p[0], $p[1]) 13 $(if ($p[0] -lt $p[1]) { $RED } else { $GREEN }) -Bold
  $null = Add-Text $s 330 ($y + 10) 80 18 ("{0}/{1}" -f $q[0], $q[1]) 13 $(if ($q[0] -lt $q[1]) { $RED } else { $GREEN }) -Bold; $y += 44 }
$null = Add-Text $s 450 100 470 16 'Failed on the original, then re-run on the new version' 11 $MUTED
$y = 124; foreach ($f in @($rb.results | Where-Object { $_.status -ne 'pass' })) {
  $now = ($ra.results | Where-Object { $_.id -eq $f.id }).status
  Add-Tag $s 450 ($y + 1) $(if ($now -eq 'pass') { 'PASSES' } else { 'FAILS' }) $(if ($now -eq 'pass') { $GREEN } else { $RED })
  $null = Add-Text $s 522 $y 398 30 $f.title 10.5 $INK; $y += 32 }
$null = Add-Text $s 40 400 380 70 'Concurrency covered: up to 20 sessions in 10 lobbies, 8 simultaneous joins, 60 join/leave cycles, 15 players behind one address. This is not a load test.' 11 $MUTED

# 10 devices
$s = Add-Slide 'Mobile and cross-device' 'Narrow windows fixed; phones still to come' 'Phones are deliberately blocked by the product today. That decision was kept; the invite is no longer a dead end.'
Add-Tag $s 40 98 'BEFORE' $RED; Add-Tag $s 196 98 'AFTER' $GREEN
$null = Add-Shot $s 'before\25-phone-invite-link.jpg' 40 122 140 'Before: invite on a phone shows no code' $RED
$null = Add-Shot $s 'after\25-phone-invite-link.jpg' 196 122 140 'After: the phone screen shows the duel code' $GREEN
$null = Add-Text $s 40 436 296 50 'Phone invite: the friend now gets the code and knows to use a computer.' 11 $INK
Add-Tag $s 390 98 'BEFORE' $RED; Add-Tag $s 660 98 'AFTER' $GREEN
$null = Add-Shot $s 'before\28-narrow-solo-miss.jpg' 390 122 248 'Before: 700 pixel window, a miss shows nothing' $RED
$null = Add-Shot $s 'after\28-narrow-solo-miss.jpg' 660 122 248 'After: guesses and clues shown' $GREEN
$null = Add-Text $s 390 450 518 36 'Solo game in a 700 px window (also 200% zoom): guesses and clues are visible again.' 11 $INK

# 11 table
$s = Add-Slide 'Product quality: before vs after' 'Scored only by what was observed or measured' 'Method: pass counts from identical playtests; measurements from identical scripts; otherwise a plain statement of what is on screen. No subjective ratings.'
$lb = Get-Pass $rb '^[LCMG]'; $la = Get-Pass $ra '^[LCMG]'; $ib = Get-Pass $rb '^I'; $ia = Get-Pass $ra '^I'
$table = @(@('Category', 'Before', 'After'),
  @('UI clarity (1280 x 800 duel)', 'Clue map off screen; no offline notice', 'Clue map on screen; offline notice'),
  @('Gameplay flow (scripted match)', ('Create to first round {0:N1} s' -f ($tb.timing.createToPlayMs / 1000)), ('{0:N1} s: unchanged; clearer miss feedback' -f ($ta.timing.createToPlayMs / 1000))),
  @('Multiplayer reliability playtests', ('{0} of {1} pass' -f $lb[0], $lb[1]), ('{0} of {1} pass' -f $la[0], $la[1])),
  @('Devices and access playtests', ('{0} of {1} pass' -f $ib[0], $ib[1]), ('{0} of {1} pass' -f $ia[0], $ia[1])),
  @('Sound download, first click', (Get-Mb $mb.soundBytesDownloaded), (Get-Mb $ma.soundBytesDownloaded)),
  @('Menu first contentful paint', ('{0:N0} ms' -f $mb.menuLoad.fcp), ('{0:N0} ms: no meaningful change' -f $ma.menuLoad.fcp)),
  @('Maintainability', 'One-file front end, no linter', 'Same structure; 4 regression tests added'),
  @('Testing coverage', '44 tests, no browser playtests', '48 tests and 54 repeatable playtests'))
$g = $s.Shapes.AddTable($table.Count, 3, 40, 100, 880, 380).Table
$g.Columns.Item(1).Width = 300; $g.Columns.Item(2).Width = 270; $g.Columns.Item(3).Width = 310
for ($r = 1; $r -le $table.Count; $r++) { for ($c = 1; $c -le 3; $c++) {
    $cell = $g.Cell($r, $c); $cell.Shape.Fill.Solid(); $cell.Shape.Fill.ForeColor.RGB = $(if ($r -eq 1) { $LINE } elseif ($r % 2) { $BG } else { $CARD })
    $tr = $cell.Shape.TextFrame.TextRange; $tr.Text = $table[$r - 1][$c - 1]; $tr.Font.Name = 'Segoe UI'; $tr.Font.Size = 12
    $tr.Font.Color.RGB = $(if ($r -eq 1) { $AMBER } elseif ($c -eq 2) { $MUTED } else { $INK }); $tr.Font.Bold = [int]($r -eq 1 -or $c -eq 1)
    $cell.Shape.TextFrame.VerticalAnchor = 3 } }

# 12 remaining
$s = Add-Slide 'Remaining opportunities' 'What is not done, and what comes next' 'None of the items on this page is complete.'
$items = @(@('1. Phone support', 'The duel cannot be played on a phone, so an invited friend needs a computer.'), @('2. Switch on the proxy setting', 'Needs the owner to confirm the deployment only exposes the port to the tunnel.'), @('3. Durability and scale', 'Duels live in one process; a restart ends them. No load test has been run.'), @('4. Accessibility', 'Airport search and clue button need screen-reader work; contrast not measured.'), @('5. Cheating and abuse', 'Daily scores can be forged; share-image uploads are open.'), @('6. Production checks', 'Maps key restrictions, billing alerts, monitoring and other browsers were not verified.'), @('7. Usage evidence', 'No analytics exist, so there are no player or retention figures to report.'), @('8. Rights to imagery', 'Confirm Google Maps terms before showing these screenshots outside the team.'))
for ($i = 0; $i -lt $items.Count; $i++) { $x = 40 + ($i % 2) * 450; $y = 108 + [Math]::Floor($i / 2) * 94
  $null = Add-Box $s $x $y 430 80; $null = Add-Text $s ($x + 16) ($y + 13) 400 20 $items[$i][0] 14 $AMBER -Bold; $null = Add-Text $s ($x + 16) ($y + 38) 398 36 $items[$i][1] 11.5 $INK }

# 13 close
$s = Add-Slide $null $null $null
Add-Logo $s 48 74 0.8
$null = Add-Text $s 48 150 350 120 'More polished, more reliable, and ready to build on' 29 $INK -Bold
$null = Add-Text $s 48 306 330 90 'Known failures from this review are fixed and covered by repeatable tests. Phone support and proof at scale are the next steps before a growth push.' 13 $MUTED
$null = Add-Shot $s 'after\17-final-standings-host.jpg' 420 130 505 'Final standings podium in the updated game' $AMBER

$pptx = Join-Path $PSScriptRoot 'ICAODLE_PRODUCT_TRANSFORMATION.pptx'; $pdf = Join-Path $PSScriptRoot 'ICAODLE_PRODUCT_TRANSFORMATION.pdf'
$pres.SaveAs($pptx, 24); $pres.SaveAs($pdf, 32)
# a picture of each slide, for checking the layout
if ($env:DECK_PREVIEW) { $i = 0; foreach ($sl in $pres.Slides) { $i++; $sl.Export((Join-Path $env:DECK_PREVIEW ("slide{0:00}.png" -f $i)), 'PNG', 1280, 720) } }
$pres.Close(); if ($app.Presentations.Count -eq 0) { $app.Quit() }
"built $pptx"
