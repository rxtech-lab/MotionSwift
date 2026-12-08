mod scene3d;

/// One instance owns both its output pixels and an equally bounded RGBA upload surface.
pub struct Surface {
    width: usize,
    height: usize,
    pixels: Vec<u8>,
    upload: Vec<u8>,
    glyphs: Vec<u8>,
    scene3d: Option<Box<scene3d::Scene3d>>,
}

#[no_mangle]
pub extern "C" fn ms_surface(width: u32, height: u32) -> *mut Surface {
    let count = width as u64 * height as u64;
    if count == 0 || count > 4_194_304 {
        return std::ptr::null_mut();
    }
    let bytes = count as usize * 4;
    Box::into_raw(Box::new(Surface {
        width: width as usize,
        height: height as usize,
        pixels: vec![0; bytes],
        upload: vec![0; bytes],
        glyphs: vec![],
        scene3d: None,
    }))
}

#[no_mangle]
pub unsafe extern "C" fn ms_release(surface: *mut Surface) {
    if !surface.is_null() {
        drop(Box::from_raw(surface));
    }
}

#[no_mangle]
pub extern "C" fn ms_pixels(surface: &Surface) -> *const u8 {
    surface.pixels.as_ptr()
}

#[no_mangle]
pub extern "C" fn ms_upload(surface: &mut Surface) -> *mut u8 {
    surface.upload.as_mut_ptr()
}

const GLYPH_SIDE: usize = 34;
const GLYPH_AREA: usize = GLYPH_SIDE * GLYPH_SIDE;

#[no_mangle]
pub extern "C" fn ms_font_masks(surface: &mut Surface) -> *mut u8 {
    surface.glyphs.resize(95 * GLYPH_AREA, 0);
    surface.glyphs.as_mut_ptr()
}

#[no_mangle]
pub extern "C" fn ms_glyph(surface: &mut Surface, code: u32, left: i32, top: i32, rgb: u32) {
    if !(32..=126).contains(&code) || surface.glyphs.is_empty() {
        return;
    }
    let glyph = (code - 32) as usize * GLYPH_AREA;
    let color = [(rgb >> 16) as u8, (rgb >> 8) as u8, rgb as u8];
    for row in 0..GLYPH_SIDE {
        let y = top + row as i32 - 1;
        if !(0..surface.height as i32).contains(&y) { continue; }
        for column in 0..GLYPH_SIDE {
            let x = left + column as i32 - 1;
            let alpha = surface.glyphs[glyph + row * GLYPH_SIDE + column];
            if alpha == 0 || !(0..surface.width as i32).contains(&x) { continue; }
            let start = (y as usize * surface.width + x as usize) * 4;
            blend(&mut surface.pixels[start..start+4], &color, alpha as u32);
        }
    }
}

#[no_mangle]
pub extern "C" fn ms_clear(surface: &mut Surface, rgb: u32) {
    let pixel = [(rgb >> 16) as u8, (rgb >> 8) as u8, rgb as u8, 255];
    for dest in surface.pixels.chunks_exact_mut(4) {
        dest.copy_from_slice(&pixel);
    }
}

#[no_mangle]
pub extern "C" fn ms_clear_transparent(surface: &mut Surface) {
    surface.pixels.fill(0);
}

fn blend(dest: &mut [u8], color: &[u8], alpha: u32) {
    if dest[3] == 255 {
        for channel in 0..3 {
            dest[channel] = ((color[channel] as u32 * alpha
                + dest[channel] as u32 * (255 - alpha)
                + 127)
                / 255) as u8;
        }
        return;
    }
    if alpha == 0 {
        return;
    }

    // The canvas consumes straight RGBA, so divide the blended color by its resulting alpha.
    let source_weight = alpha * 255;
    let dest_weight = dest[3] as u32 * (255 - alpha);
    let total = source_weight + dest_weight;
    for channel in 0..3 {
        dest[channel] = ((color[channel] as u32 * source_weight
            + dest[channel] as u32 * dest_weight
            + total / 2)
            / total) as u8;
    }
    dest[3] = ((total + 127) / 255) as u8;
}

#[no_mangle]
pub extern "C" fn ms_rect(
    surface: &mut Surface,
    left: f32,
    top: f32,
    width: f32,
    height: f32,
    radius: f32,
    rgb: u32,
) {
    // Yoga rounds the two absolute edges independently onto the pixel grid.
    let (x0, y0) = (left.round() as i32, top.round() as i32);
    let (x1, y1) = ((left + width).round() as i32, (top + height).round() as i32);
    let r = radius.min((x1 - x0).min(y1 - y0) as f32 * 0.5).max(0.0);
    let pixel = [(rgb >> 16) as u8, (rgb >> 8) as u8, rgb as u8, 255];
    for y in y0.max(0)..y1.min(surface.height as i32) {
        for x in x0.max(0)..x1.min(surface.width as i32) {
            let dx = (r - (x - x0).min(x1 - 1 - x) as f32 - 0.5).max(0.0);
            let dy = (r - (y - y0).min(y1 - 1 - y) as f32 - 0.5).max(0.0);
            let offset = (y as usize * surface.width + x as usize) * 4;
            let dest = &mut surface.pixels[offset..offset + 4];
            if dx == 0.0 || dy == 0.0 {
                dest.copy_from_slice(&pixel);
            } else {
                let coverage = (r + 0.5 - (dx * dx + dy * dy).sqrt()).clamp(0.0, 1.0);
                blend(dest, &pixel, (coverage * 255.0).round() as u32);
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn ms_composite(surface: &mut Surface) {
    for (dest, src) in surface
        .pixels
        .chunks_exact_mut(4)
        .zip(surface.upload.chunks_exact(4))
    {
        if src[3] == 255 {
            dest.copy_from_slice(src);
        } else if src[3] > 0 {
            blend(dest, src, src[3] as u32);
        }
    }
}
