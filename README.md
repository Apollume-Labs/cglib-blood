# CGLib for Blood

Camera calibration from photos of a chessboard, written in the [Blood](https://github.com/anomalyco/blood) language.
By Apollume. Created by Zakariae Mrabet.

It finds the corners of the board in each photo and computes the focal lengths, the image centre and the lens
distortion. The names and the order of the values are those of OpenCV: `fx, fy, cx, cy, k1, k2, p1, p2, k3`.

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
blood pkg add ADDRESS --tag v0.1.0 --path cglib
```

This writes the package and its exact commit into `package.blood` and `package.lock`.

```blood
let board = cglib.Board { cols: 9, rows: 6, square: 25.0 }
let views: Vec<Vec<cglib.Point>> = []
for photo in photos { views.push(cglib.find_corners(photo.gray, width, height, board)?) }
let result = cglib.calibrate(board, views, width, height, cglib.Options {})?
// result.camera, result.deviation, result.rms, result.poses
```

`cols` and `rows` count the inner corners, where four squares meet. A board with 10 by 7 squares has 9 by 6.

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

Open `dist/calibrate.html` in a browser. It is one file and works without a server or a network.

## Take good photos

1. Use 10 to 20 photos from one camera, with the same zoom, focus and size.
2. Tilt the board differently in each photo. At least 3 different tilts are required.
3. Show the whole board, flat, with a plain border around it.
4. Use a board with an even number of corners on one side and an odd number on the other.

## Tests

```sh
blood check && blood test && blood lint
web/build.sh
node web/web_test.cjs
scripts/get_photos.sh PHOTOS                # downloads OpenCV's 26 sample photos
node web/page_test.cjs PHOTOS OUTPUT        # needs Playwright 1.63.0; both folders must exist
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

## Limits

- Not for fisheye lenses, for two cameras together, or for other patterns than a chessboard.
- A photo with a hidden corner is refused as a whole.
- The turning mark that phones store in a photo is ignored on purpose. A program that does turn the photo needs the
  numbers turned too.
- On Linux arm64 the tests pass in an emulator (QEMU). They have not run on a real arm64 computer yet.
- Not tested: Windows, macOS, browsers other than Chromium, photos from phones, photos above 5 megapixels.

## License

MIT
