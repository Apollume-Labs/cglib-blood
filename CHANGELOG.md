# Changelog

## 0.1.0 - not released yet

First version. It needs Blood 0.0.26.

- `cglib`: finds the corners of a chessboard in a photo and computes the camera: focal lengths, image centre, five lens
  values, their uncertainty, and the position of the board in each photo. It also removes the lens distortion from
  points and photos.
- `cli`: a command line tool that reads photo files and writes the camera as JSON.
- `web`: a page that calibrates in the browser and saves the camera as JSON or as YAML for OpenCV. It can print a board.
- `compare`: a script that compares the results with OpenCV.
