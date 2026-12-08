mod shading;

use self::shading::{Frame, Material, Vec3, FRAME_WORDS, LIGHT_WORDS, OBJECT_WORDS};
use crate::{blend, ms_clear, Surface};

struct Geometry {
    vertices: Vec<[f32; 6]>,
    indices: Vec<u32>,
}

pub struct Scene3d {
    depth: Vec<f32>,
    frame_input: Vec<f32>,
    frame: Frame,
    frame_dirty: bool,
    object: [f32; OBJECT_WORDS],
    geometries: Vec<Geometry>,
    transformed: Vec<Vertex>,
    srgb: Vec<f32>,
}

impl Scene3d {
    fn new(size: usize) -> Self {
        Self {
            depth: vec![0.0; size],
            frame_input: Vec::new(),
            frame: Frame::default(),
            frame_dirty: false,
            object: [0.0; OBJECT_WORDS],
            geometries: Vec::new(),
            transformed: Vec::new(),
            srgb: (0..=4096)
                .map(|i| {
                    let linear = i as f32 / 4096.0;
                    255.0
                        * if linear <= 0.0031308 {
                            linear * 12.92
                        } else {
                            1.055 * linear.powf(1.0 / 2.4) - 0.055
                        }
                })
                .collect(),
        }
    }
}

#[no_mangle]
pub extern "C" fn ms_3d_begin(surface: &mut Surface, background: u32, lights: u32) -> *mut f32 {
    if lights > 64 {
        return std::ptr::null_mut();
    }
    ms_clear(surface, background);
    let size = surface.width * surface.height;
    let scene = surface
        .scene3d
        .get_or_insert_with(|| Box::new(Scene3d::new(size)));
    scene.depth.fill(0.0);
    scene
        .frame_input
        .resize(FRAME_WORDS + lights as usize * LIGHT_WORDS, 0.0);
    scene.frame_dirty = true;
    scene.frame_input.as_mut_ptr()
}

#[no_mangle]
pub extern "C" fn ms_3d_object(surface: &mut Surface) -> *mut f32 {
    surface
        .scene3d
        .as_mut()
        .map_or(std::ptr::null_mut(), |scene| scene.object.as_mut_ptr())
}

#[no_mangle]
pub extern "C" fn ms_3d_geometry(surface: &mut Surface, vertices: u32, indices: u32) -> u32 {
    let Some(scene) = surface.scene3d.as_mut() else {
        return u32::MAX;
    };
    if vertices == 0 || vertices > 262_144 || indices > 1_572_864 {
        return u32::MAX;
    }
    let id = scene.geometries.len() as u32;
    scene.geometries.push(Geometry {
        vertices: vec![[0.0; 6]; vertices as usize],
        indices: vec![0; indices as usize],
    });
    id
}

#[no_mangle]
pub extern "C" fn ms_3d_vertices(surface: &mut Surface, id: u32) -> *mut f32 {
    surface
        .scene3d
        .as_mut()
        .and_then(|scene| scene.geometries.get_mut(id as usize))
        .map_or(std::ptr::null_mut(), |mesh| {
            mesh.vertices.as_mut_ptr().cast()
        })
}

#[no_mangle]
pub extern "C" fn ms_3d_indices(surface: &mut Surface, id: u32) -> *mut u32 {
    surface
        .scene3d
        .as_mut()
        .and_then(|scene| scene.geometries.get_mut(id as usize))
        .map_or(std::ptr::null_mut(), |mesh| mesh.indices.as_mut_ptr())
}

#[derive(Clone, Copy, Default)]
struct Vertex {
    position: Vec3,
    normal: Vec3,
}

impl Vertex {
    fn lerp(self, other: Self, t: f32) -> Self {
        Self {
            position: self.position + (other.position - self.position) * t,
            normal: self.normal + (other.normal - self.normal) * t,
        }
    }
}

fn transform(vertex: &[f32; 6], matrix: &[f32]) -> Vertex {
    let [x, y, z, nx, ny, nz] = *vertex;
    Vertex {
        position: Vec3(
            matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
            matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
            matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14],
        ),
        normal: Vec3(
            matrix[16] * nx + matrix[19] * ny + matrix[22] * nz,
            matrix[17] * nx + matrix[20] * ny + matrix[23] * nz,
            matrix[18] * nx + matrix[21] * ny + matrix[24] * nz,
        )
        .normalized(),
    }
}

#[no_mangle]
pub extern "C" fn ms_3d_draw(surface: &mut Surface, id: u32) {
    let Some(scene) = surface.scene3d.as_mut() else {
        return;
    };
    let Some(mesh) = scene.geometries.get(id as usize) else {
        return;
    };
    if scene.frame_dirty {
        scene.frame.read(&scene.frame_input);
        scene.frame_dirty = false;
    }
    let material = Material::from_words(&scene.object);
    scene.transformed.clear();
    scene.transformed.extend(
        mesh.vertices
            .iter()
            .map(|vertex| transform(vertex, &scene.object)),
    );
    let mut raster = Raster {
        width: surface.width,
        height: surface.height,
        pixels: &mut surface.pixels,
        depth: &mut scene.depth,
        frame: &scene.frame,
        srgb: &scene.srgb,
        material: &material,
    };
    if mesh.indices.is_empty() {
        for triangle in scene.transformed.chunks_exact(3) {
            raster.clip_triangle([triangle[0], triangle[1], triangle[2]]);
        }
    } else {
        for triangle in mesh.indices.chunks_exact(3) {
            let [a, b, c] = [triangle[0], triangle[1], triangle[2]]
                .map(|index| scene.transformed.get(index as usize));
            if let [Some(a), Some(b), Some(c)] = [a, b, c] {
                raster.clip_triangle([*a, *b, *c]);
            }
        }
    }
}

#[derive(Clone, Copy)]
struct Projected {
    x: f32,
    y: f32,
    inv_depth: f32,
}

struct Edge {
    x_step: f32,
    y_step: f32,
    offset: f32,
    inclusive: bool,
}

impl Edge {
    fn new(a: Projected, b: Projected) -> Self {
        let x_step = a.y - b.y;
        let y_step = b.x - a.x;
        Self {
            x_step,
            y_step,
            offset: a.x * b.y - a.y * b.x,
            inclusive: x_step > 0.0 || (x_step == 0.0 && y_step > 0.0),
        }
    }

    fn at(&self, x: f32, y: f32) -> f32 {
        self.x_step * x + self.y_step * y + self.offset
    }

    fn contains(&self, distance: f32) -> bool {
        distance > 0.0 || (distance == 0.0 && self.inclusive)
    }
}

struct Raster<'a> {
    width: usize,
    height: usize,
    pixels: &'a mut [u8],
    depth: &'a mut [f32],
    frame: &'a Frame,
    material: &'a Material,
    srgb: &'a [f32],
}

impl Raster<'_> {
    fn clip_triangle(&mut self, vertices: [Vertex; 3]) {
        let near = self.frame.near;
        if vertices.iter().all(|v| -v.position.2 >= near) {
            self.triangle(vertices);
            return;
        }
        let mut output = [Vertex::default(); 4];
        let mut count = 0;
        let mut previous = vertices[2];
        let mut previous_depth = -previous.position.2;
        for vertex in vertices {
            let depth = -vertex.position.2;
            if (depth >= near) != (previous_depth >= near) {
                output[count] =
                    previous.lerp(vertex, (near - previous_depth) / (depth - previous_depth));
                count += 1;
            }
            if depth >= near {
                output[count] = vertex;
                count += 1;
            }
            previous = vertex;
            previous_depth = depth;
        }
        for index in 2..count {
            self.triangle([output[0], output[index - 1], output[index]]);
        }
    }

    fn project(&self, vertex: Vertex) -> Projected {
        let [scale_x, scale_y, offset_x, offset_y] = self.frame.projection;
        let inv_depth = -vertex.position.2.recip();
        Projected {
            x: (vertex.position.0 * inv_depth * scale_x - offset_x + 1.0) * self.width as f32 * 0.5,
            y: (1.0 - vertex.position.1 * inv_depth * scale_y + offset_y)
                * self.height as f32
                * 0.5,
            inv_depth,
        }
    }

    fn triangle(&mut self, mut vertices: [Vertex; 3]) {
        let mut screen = vertices.map(|vertex| self.project(vertex));
        let signed_area = Edge::new(screen[0], screen[1]).at(screen[2].x, screen[2].y);
        if !signed_area.is_finite() || signed_area.abs() < 1e-5 {
            return;
        }
        // Canvas coordinates point down, so a CCW front face has negative signed area.
        let front = signed_area < 0.0;
        if (front && self.material.side == 1) || (!front && self.material.side == 0) {
            return;
        }
        let normal_sign = if front { 1.0 } else { -1.0 };
        let face_normal = if self.material.flat_shading {
            Some(
                (vertices[1].position - vertices[0].position)
                    .cross(vertices[2].position - vertices[0].position)
                    .normalized()
                    * normal_sign,
            )
        } else {
            None
        };
        if front {
            vertices.swap(1, 2);
            screen.swap(1, 2);
        }
        let [a, b, c] = screen;
        let min_x = (a.x.min(b.x).min(c.x) - 0.5).ceil().max(0.0) as usize;
        let min_y = (a.y.min(b.y).min(c.y) - 0.5).ceil().max(0.0) as usize;
        let max_x = ((a.x.max(b.x).max(c.x) + 0.5).floor() as usize).min(self.width);
        let max_y = ((a.y.max(b.y).max(c.y) + 0.5).floor() as usize).min(self.height);
        let edges = [Edge::new(b, c), Edge::new(c, a), Edge::new(a, b)];
        let inverse_area = signed_area.abs().recip();
        let weights = screen.map(|point| point.inv_depth * inverse_area);
        let far = self.frame.far.recip();

        for y in min_y..max_y {
            let [mut e0, mut e1, mut e2] =
                std::array::from_fn(|i| edges[i].at(min_x as f32 + 0.5, y as f32 + 0.5));
            for x in min_x..max_x {
                if edges[0].contains(e0) && edges[1].contains(e1) && edges[2].contains(e2) {
                    let w0 = e0 * weights[0];
                    let w1 = e1 * weights[1];
                    let w2 = e2 * weights[2];
                    let depth = w0 + w1 + w2;
                    let index = y * self.width + x;
                    if depth >= far && (!self.material.depth_test || depth > self.depth[index]) {
                        if self.material.depth_write {
                            self.depth[index] = depth;
                        }
                        let position = (vertices[0].position * w0
                            + vertices[1].position * w1
                            + vertices[2].position * w2)
                            * depth.recip();
                        let normal = face_normal.unwrap_or_else(|| {
                            (vertices[0].normal * w0
                                + vertices[1].normal * w1
                                + vertices[2].normal * w2)
                                .normalized()
                                * normal_sign
                        });
                        let color = self.frame.shade(self.material, position, normal);
                        let pixel = color.map(|value| {
                            self.srgb[(value.clamp(0.0, 1.0) * 4096.0).round() as usize]
                        });
                        let pixel = self
                            .frame
                            .fog(pixel, -position.2, self.material.fog)
                            .map(|value| value.round() as u8);
                        let offset = index * 4;
                        let dest = &mut self.pixels[offset..offset + 4];
                        if self.material.opacity == 255 {
                            dest[..3].copy_from_slice(&pixel);
                        } else {
                            blend(dest, &pixel, self.material.opacity);
                        }
                    }
                }
                e0 += edges[0].x_step;
                e1 += edges[1].x_step;
                e2 += edges[2].x_step;
            }
        }
    }
}
