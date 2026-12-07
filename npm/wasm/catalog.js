export const catalog = {
  "Pulse": {
    "width": 640,
    "height": 360,
    "fps": 30,
    "duration": 90,
    "background": "#1d3557",
    "layers": [
      {
        "source": "pulse-spring",
        "kind": "shape",
        "x": 300,
        "y": 160,
        "width": 40,
        "height": 40,
        "radius": 32,
        "color": "#e63946",
        "name": "Spring",
        "expressions": {
          "width": "size",
          "height": "size",
          "x": "Centered in scene",
          "y": "Centered in scene"
        }
      },
      {
        "source": "pulse-light",
        "kind": "shape",
        "x": 32,
        "y": 32,
        "width": 48,
        "height": 48,
        "radius": 0,
        "color": "#f1faee",
        "name": "Light square",
        "expressions": {
          "y": "interpolate(frame, [0, 89], [32, 280])"
        }
      }
    ]
  },
  "Title": {
    "width": 640,
    "height": 360,
    "fps": 30,
    "duration": 90,
    "background": "#173d36",
    "layers": [
      {
        "source": "title-accent",
        "kind": "shape",
        "x": 54,
        "y": 125,
        "width": 48,
        "height": 5,
        "radius": 0,
        "color": "#b4ecc7",
        "name": "Accent",
        "expressions": {}
      },
      {
        "source": "title-text",
        "kind": "text",
        "x": 52,
        "y": 153,
        "radius": 0,
        "color": "#f5f4e9",
        "text": "Frame Study",
        "fontSize": 32,
        "name": "Title",
        "expressions": {}
      }
    ]
  },
  "Blank": {
    "width": 640,
    "height": 360,
    "fps": 30,
    "duration": 90,
    "background": "#132923",
    "layers": []
  }
};
