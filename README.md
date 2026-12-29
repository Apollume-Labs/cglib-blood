# CGLib for Blood

Camera calibration from photos of a chessboard, written in the [Blood](https://github.com/anomalyco/blood) language.
By Apollume. Created by Zakariae Mrabet.

It finds the corners of the board in each photo and computes the focal lengths, the image centre and the lens
distortion. The names and the order of the values are those of OpenCV: `fx, fy, cx, cy, k1, k2, p1, p2, k3`.

This is not the Java library `cglib`. For Python there is [CGLib](https://github.com/Apollume-Labs/CGLib), another
project by Apollume on the same subject. The two share no code.

| Folder | What it is |
|---|---|
| `cglib` | The library. It needs no access to files, network or anything else outside. |
| `cli` | A command line tool that reads JPEG, PNG and other photo files. |
| `web` | The library as WebAssembly and a page that calibrates in the browser. The photos stay on the computer. |
| `compare` | A Python script that compares the results with OpenCV. |

Status: first version, 0.1.0. It is pinned to Blood 0.0.26, because the language still changes.

## Use the library

Add it to your project from the web address of this repository:

```sh
blood pkg add https://github.com/Apollume-Labs/cglib-blood --tag v0.1.0 --path cglib
blood pkg add image        # Blood's own package that reads JPEG and PNG
```

This writes the package and its exact commit into `package.blood` and `package.lock`. A complete program:

```blood
namespace app

pub fn main() -> u8 needs { std.sys.Env, std.sys.Fs, std.sys.Stdio } {
    let board = cglib.Board { cols: 9, rows: 6, square: 25.0 }
    let views: Vec<Vec<cglib.Point>> = []
    let width: u64 = 0
    let height: u64 = 0
    for path in std.os.args() {
        let bytes = match try std.sys.Fs.read(path) {
            .Ok(b) => b
            .Err(_) => {
                std.sys.Stdio.eprintln("$path: cannot be opened")
                return 1
            }
        }
        let photo = match try image.decode(bytes, image.Caps.default()) {
            .Ok(p) => p
            .Err(_) => {
                std.sys.Stdio.eprintln("$path: not a photo")
                return 1
            }
        }
        if width != 0 && (width != photo.w.to_u64() || height != photo.h.to_u64()) {
            std.sys.Stdio.eprintln("$path: all photos must have the same size")
            return 1
        }
        width = photo.w.to_u64()
        height = photo.h.to_u64()
        match try cglib.find_corners(cglib.gray_from_rgba(photo.pixels), width, height, board) {
            .Ok(corners) => views.push(corners)
            .Err(e) => std.sys.Stdio.eprintln("$path: ${e.message()}")
        }
    }
    match try cglib.calibrate(board, views, width, height, cglib.Options {}) {
        .Ok(r) => {
            std.sys.Stdio.eprintln("fx ${r.camera.fx} fy ${r.camera.fy} error ${r.rms} pixels")
            0
        }
        .Err(e) => {
            std.sys.Stdio.eprintln(e.message())
            1
        }
    }
}
```

The answer holds `camera`, `deviation`, `rms` and `poses`. The error `e` is one of the cases of `cglib.Error`;
`e.message()` gives it as a sentence.

`cols` and `rows` count the inner corners, where four squares meet. A board with 10 by 7 squares has 9 by 6.
Each number can be 3 to 64.

## Use the command line tool

```sh
blood build cglib_cli.main -o ./cglib-tool
./cglib-tool 9 6 25 photos/*.jpg            # the camera, as JSON
./cglib-tool corners 9 6 25 photos/*.jpg    # the corners of each photo
```

On x86-64 this program needs a processor with AVX2 and system libraries as new as those of the computer that built it.
`scripts/build_release.sh` builds one that runs on any Linux x86-64.

## Use the page

```sh
web/build.sh      # needs Python 3; writes dist/calibrate.html
```

Open `dist/calibrate.html` in a browser. It is one file and works without a server or a network. It can also print a board.

## Take good photos

1. Use 10 to 20 photos from one camera, with the same zoom, focus and size.
2. Tilt the board differently in each photo. At least 3 different tilts are required.
3. Show the whole board, flat, with a plain border around it.
4. Use a board with an even number of corners on one side and an odd number on the other. Other boards look the same
   when they are turned by 180 degrees, so the positions of the board can be turned too.

## Tests

```sh
blood check && blood test && blood lint
web/build.sh
node web/web_test.cjs
scripts/get_photos.sh PHOTOS                # downloads OpenCV's 26 sample photos
node web/page_test.cjs PHOTOS OUTPUT        # needs Playwright 1.63.0; both folders must exist
node web/engines_test.cjs firefox PHOTOS OUTPUT    # or webkit, safari, chromium; needs the WebDriver of that browser
node scripts/check_photos.cjs ./cglib-tool PHOTOS                # fails when the results get worse
scripts/check_package.sh                    # adds the library to a new project through git
python3 compare/compare_with_opencv.py ./cglib-tool PHOTOS 24    # needs compare/requirements.txt
```

With `--check` at the end, the comparison fails when the results get worse than its limits.

## Measured

Blood 0.0.26 and OpenCV 5.1.0 on Linux x86-64, 29 December 2026.

OpenCV's own 26 sample photos (640 x 480, board of 9 by 6). The error is the root mean square distance in pixels
between the found corners and the computed camera. It shows how well the corners fit, not the true error of the camera.

| Corners from | Boards found | Error, left camera | Error, right camera |
|---|---|---|---|
| CGLib | 26 of 26 | 0.178 | 0.180 |
| OpenCV, `cornerSubPix` window 5 | 26 of 26 | 0.195 | 0.207 |
| OpenCV, `cornerSubPix` window 11 | 26 of 26 | 0.409 | 0.459 |
| OpenCV, `findChessboardCornersSB` | 26 of 26 | 0.235 | 0.236 |

With the same corners, CGLib and OpenCV compute the same camera: focal lengths and centre differ by less than 0.0001 pixels.

Computed photos, where the exact corners are known: 24 photos for each row, 8 for the large ones. Mean distance to the
exact corner in pixels. All three found every board.

| Photos | CGLib | OpenCV, window 5 | OpenCV, SB |
|---|---|---|---|
| clean | 0.018 | 0.038 | 0.043 |
| noisy | 0.067 | 0.082 | 0.060 |
| blurred | 0.036 | 0.116 | 0.057 |
| far away | 0.032 | 0.039 | 0.038 |
| uneven light | 0.036 | 0.050 | 0.088 |
| square board 7x7 | 0.024 | 0.043 | 0.037 |
| large photo | 0.050 | 0.099 | 0.043 |

Real photos: 549 photos from 24 public collections on GitHub, 190 of them taken with phones (Apple, Google, Samsung,
Xiaomi, OnePlus, vivo), up to 24 megapixels. The photos are not part of this project.

| Photos | CGLib, boards found |
|---|---|
| all 549 | 540 |
| the 190 from phones | 189 |

OpenCV's `findChessboardCorners` found 157 of the 190 phone photos, on copies made smaller to 1400 pixels.
No wrong board was found with the correct board size. The 9 others were refused.

## Limits

- Not for fisheye lenses, for two cameras together, or for other patterns than a chessboard.
- A photo with a hidden corner is refused as a whole.
- Give the size of the whole board. When a photo cuts the board off and a smaller size is asked for, the part that is
  visible can be accepted as that smaller board.
- `deviation` counts only random noise in the corners. The true error can be several times larger, above all with fewer
  than 10 photos. A low `rms` alone does not prove a good calibration.
- A lens that bends the board strongly can be refused.
- The turning mark that phones store in a photo is ignored on purpose. A program that does turn the photo needs the
  numbers turned too.
- The library and the tool are tested on GitHub's machines for Linux x86-64, Linux arm64, macOS (Apple processor) and
  Windows. Blood itself calls its Windows version experimental.
- The page makes photos above 16.8 megapixels smaller to find the corners. The numbers are those of the full size.
- The page was tested on Linux with Chromium 159, Firefox 162 and WebKitGTK 2.52, the engine family of Safari.
- Not tested: the page on Windows, on macOS, in Safari itself or on a real phone, HEIC photos, real photos above 24 megapixels.

## License

MIT
