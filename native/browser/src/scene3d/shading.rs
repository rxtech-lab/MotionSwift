use std::f32::consts::FRAC_1_PI;
use std::ops::{Add, Mul, Sub};

// Float32 packets shared with the browser scene adapter. The object packet starts with a
// column-major model-view matrix and its 3x3 normal matrix.
pub const FRAME_WORDS: usize = 17;
pub const LIGHT_WORDS: usize = 17;
pub const OBJECT_WORDS: usize = 41;

#[derive(Clone, Copy, Default)]
pub struct Vec3(pub f32, pub f32, pub f32);

impl Vec3 {
    const ONE: Self = Self(1.0, 1.0, 1.0);

    fn read(words: &[f32]) -> Self {
        Self(words[0], words[1], words[2])
    }

    pub fn map<T>(self, mut transform: impl FnMut(f32) -> T) -> [T; 3] {
        [transform(self.0), transform(self.1), transform(self.2)]
    }

    fn dot(self, other: Self) -> f32 {
        self.0 * other.0 + self.1 * other.1 + self.2 * other.2
    }

    pub fn cross(self, other: Self) -> Self {
        Self(
            self.1 * other.2 - self.2 * other.1,
            self.2 * other.0 - self.0 * other.2,
            self.0 * other.1 - self.1 * other.0,
        )
    }

    pub fn normalized(self) -> Self {
        self * self.dot(self).max(1e-12).sqrt().recip()
    }
}

impl Add for Vec3 {
    type Output = Self;
    fn add(self, other: Self) -> Self {
        Self(self.0 + other.0, self.1 + other.1, self.2 + other.2)
    }
}

impl Sub for Vec3 {
    type Output = Self;
    fn sub(self, other: Self) -> Self {
        Self(self.0 - other.0, self.1 - other.1, self.2 - other.2)
    }
}

impl Mul<f32> for Vec3 {
    type Output = Self;
    fn mul(self, scalar: f32) -> Self {
        Self(self.0 * scalar, self.1 * scalar, self.2 * scalar)
    }
}

impl Mul for Vec3 {
    type Output = Self;
    fn mul(self, other: Self) -> Self {
        Self(self.0 * other.0, self.1 * other.1, self.2 * other.2)
    }
}

fn smoothstep(start: f32, end: f32, value: f32) -> f32 {
    let t = ((value - start) / (end - start).max(1e-6)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

struct Light {
    kind: u32,
    direction: Vec3,
    position: Vec3,
    color: Vec3,
    ground: Vec3,
    distance: f32,
    decay: f32,
    cone: f32,
    penumbra: f32,
}

impl Light {
    fn read(words: &[f32]) -> Self {
        Self {
            kind: words[0] as u32,
            direction: Vec3::read(&words[1..]),
            position: Vec3::read(&words[4..]),
            color: Vec3::read(&words[7..]),
            ground: Vec3::read(&words[10..]),
            distance: words[13],
            decay: words[14],
            cone: words[15],
            penumbra: words[16],
        }
    }

    fn incident(&self, position: Vec3) -> (Vec3, Vec3) {
        if self.kind == 0 {
            return (self.direction, self.color);
        }
        let delta = self.position - position;
        let distance_squared = delta.dot(delta).max(1e-12);
        let direction = delta * distance_squared.sqrt().recip();
        let mut falloff = if self.decay == 2.0 {
            distance_squared
        } else {
            distance_squared.powf(self.decay * 0.5)
        }
        .max(0.01)
        .recip();
        if self.distance > 0.0 {
            let ratio = distance_squared / (self.distance * self.distance);
            let cutoff = (1.0 - ratio * ratio).max(0.0);
            falloff *= cutoff * cutoff;
        }
        if self.kind == 3 {
            falloff *= smoothstep(self.cone, self.penumbra, direction.dot(self.direction));
        }
        (direction, self.color * falloff)
    }
}

pub struct Material {
    color: Vec3,
    diffuse: Vec3,
    emissive: Vec3,
    specular: Vec3,
    dielectric: Vec3,
    alpha_squared: f32,
    shininess: f32,
    model: u32,
    tone_mapped: bool,
    pub side: u32,
    pub opacity: u32,
    pub flat_shading: bool,
    pub depth_test: bool,
    pub depth_write: bool,
    pub fog: bool,
}

impl Material {
    pub fn from_words(words: &[f32]) -> Self {
        let flags = words[39] as u32;
        let model = words[40] as u32;
        let color = Vec3::read(&words[25..]);
        let metalness = if model == 3 { words[36] } else { 0.0 };
        let ior = (words[38] - 1.0) / (words[38] + 1.0);
        let dielectric = Vec3::ONE * (ior * ior);
        let roughness = words[35].max(0.045);
        let alpha = roughness * roughness;
        Self {
            color,
            diffuse: color * ((1.0 - metalness) * FRAC_1_PI),
            emissive: Vec3::read(&words[28..]),
            dielectric,
            specular: if model == 3 {
                dielectric * (1.0 - metalness) + color * metalness
            } else {
                Vec3::read(&words[31..])
            },
            alpha_squared: alpha * alpha,
            shininess: words[37],
            model,
            side: flags & 3,
            flat_shading: flags & 4 != 0,
            depth_test: flags & 8 != 0,
            depth_write: flags & 16 != 0,
            tone_mapped: flags & 32 != 0,
            fog: flags & 64 != 0,
            opacity: (words[34].clamp(0.0, 1.0) * 255.0).round() as u32,
        }
    }
}

#[derive(Default)]
pub struct Frame {
    pub projection: [f32; 4],
    pub near: f32,
    pub far: f32,
    ambient: Vec3,
    fog: [f32; 3],
    fog_near: f32,
    fog_far: f32,
    fog_density: f32,
    fog_kind: u32,
    tone_mapping: bool,
    lights: Vec<Light>,
}

impl Frame {
    pub fn read(&mut self, words: &[f32]) {
        self.projection.copy_from_slice(&words[..4]);
        self.near = words[4];
        self.far = words[5];
        self.ambient = Vec3::read(&words[6..]);
        self.fog.copy_from_slice(&words[9..12]);
        self.fog_near = words[12];
        self.fog_far = words[13];
        self.fog_density = words[14];
        self.fog_kind = words[15] as u32;
        self.tone_mapping = words[16] != 0.0;
        self.lights.clear();
        self.lights.extend(
            words[FRAME_WORDS..]
                .chunks_exact(LIGHT_WORDS)
                .map(Light::read),
        );
    }

    pub fn fog(&self, color: [f32; 3], depth: f32, enabled: bool) -> [f32; 3] {
        if !enabled || self.fog_kind == 0 {
            return color;
        }
        let fraction = if self.fog_kind == 2 {
            let dense = depth * self.fog_density;
            1.0 - (-(dense * dense)).exp()
        } else {
            smoothstep(self.fog_near, self.fog_far, depth)
        };
        std::array::from_fn(|i| color[i] + (self.fog[i] - color[i]) * fraction)
    }

    pub fn shade(&self, material: &Material, position: Vec3, normal: Vec3) -> Vec3 {
        let linear = if material.model == 0 {
            material.color
        } else {
            let view = (position * -1.0).normalized();
            let dot_nv = normal.dot(view).max(0.0);
            let mut indirect = self.ambient;
            let mut outgoing = material.emissive;
            for light in &self.lights {
                if light.kind == 1 {
                    let weight = 0.5 + 0.5 * normal.dot(light.direction);
                    indirect = indirect + light.ground + (light.color - light.ground) * weight;
                    continue;
                }
                let (direction, color) = light.incident(position);
                let dot_nl = normal.dot(direction);
                if dot_nl <= 0.0 {
                    continue;
                }
                let irradiance = color * dot_nl;
                let diffuse = material.diffuse;
                if material.model == 1 {
                    outgoing = outgoing + irradiance * diffuse;
                    continue;
                }
                let half_dir = (direction + view).normalized();
                let dot_nh = normal.dot(half_dir).max(0.0);
                let dot_vh = view.dot(half_dir).clamp(0.0, 1.0);
                let specular = fresnel(material.specular, dot_vh);
                let reflected = if material.model == 2 {
                    diffuse
                        + specular
                            * (0.25
                                * FRAC_1_PI
                                * (material.shininess * 0.5 + 1.0)
                                * dot_nh.powf(material.shininess))
                } else {
                    let a2 = material.alpha_squared;
                    let gv = dot_nl * (a2 + (1.0 - a2) * dot_nv * dot_nv).sqrt();
                    let gl = dot_nv * (a2 + (1.0 - a2) * dot_nl * dot_nl).sqrt();
                    let denominator = dot_nh * dot_nh * (a2 - 1.0) + 1.0;
                    let distribution = FRAC_1_PI * a2 / (denominator * denominator);
                    diffuse * (Vec3::ONE - fresnel(material.dielectric, dot_vh))
                        + specular * (0.5 * distribution / (gv + gl).max(1e-6))
                };
                outgoing = outgoing + irradiance * reflected;
            }
            let indirect_diffuse = if material.model == 3 {
                material.diffuse * (Vec3::ONE - material.dielectric)
            } else {
                material.diffuse
            };
            outgoing + indirect * indirect_diffuse
        };
        if self.tone_mapping && material.tone_mapped {
            filmic(linear)
        } else {
            linear
        }
    }
}

fn fresnel(color: Vec3, dot: f32) -> Vec3 {
    let t = 1.0 - dot;
    let square = t * t;
    color + (Vec3::ONE - color) * (square * square * t)
}

// ACES fit used by the native ThreeCanvas shader.
fn filmic(color: Vec3) -> Vec3 {
    let Vec3(r, g, b) = color * (1.0 / 0.6);
    let input = [
        0.59719 * r + 0.35458 * g + 0.04823 * b,
        0.07600 * r + 0.90834 * g + 0.01566 * b,
        0.02840 * r + 0.13383 * g + 0.83777 * b,
    ];
    let [r, g, b] = input
        .map(|v| (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081));
    Vec3(
        1.60475 * r - 0.53108 * g - 0.07367 * b,
        -0.10208 * r + 1.10813 * g - 0.00605 * b,
        -0.00327 * r - 0.07276 * g + 1.07602 * b,
    )
}
