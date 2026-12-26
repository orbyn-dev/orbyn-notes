use serde_json::Value;
use std::io::{self, BufRead, Write};
use std::sync::atomic::{AtomicU8, Ordering};
use tauri::{Manager, WebviewWindow};

// Only a dedicated launch can own the inherited pipes. An ordinary launch,
// including a second-instance activation, cannot enable the bridge.
pub(crate) struct Session(AtomicU8);
const START: u8 = 1;
const REPLY: u8 = 2;

impl Session {
    pub(crate) fn launch() -> Self {
        let enabled = std::env::args_os().skip(1).eq(["--notes-mcp"])
            && std::env::var_os("ORBYN_NOTES_MCP_SESSION").as_deref() == Some("1".as_ref());
        Self(AtomicU8::new(if enabled { START } else { 0 }))
    }
}

fn read_request(reader: impl BufRead) -> Option<Value> {
    let mut frame = Vec::new();
    reader.take(32768).read_until(b'\n', &mut frame).ok()?;
    if frame.last() != Some(&b'\n') {
        return None;
    }
    let request: Value = serde_json::from_slice(&frame).ok()?;
    request.is_object().then_some(request)
}

// One outstanding exchange. A closed pipe, failed write or cancelled read
// leaves the session disabled. Never block the window thread on the host.
#[tauri::command]
pub(crate) async fn mcp_next(
    window: WebviewWindow,
    reply: Option<Value>,
) -> Result<Option<Value>, String> {
    super::verify_caller(&window)?;
    let session = window.state::<Session>();
    let expected = if reply.is_some() { REPLY } else { START };
    if session
        .0
        .compare_exchange(expected, 0, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Ok(None);
    }
    let request = tauri::async_runtime::spawn_blocking(move || {
        {
            let reply = reply.unwrap_or(Value::Null);
            let mut output = io::stdout().lock();
            writeln!(output, "{reply}").ok()?;
            output.flush().ok()?;
        }
        read_request(io::stdin().lock())
    })
    .await
    .unwrap_or_default();
    if request.is_some() {
        session.0.store(REPLY, Ordering::Release);
    }
    Ok(request)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_complete_bounded_objects() {
        let mut input = &b"{}\n{\"op\":\"read\"}\n"[..];
        assert!(read_request(&mut input).is_some());
        assert_eq!(read_request(&mut input).unwrap()["op"], "read");
        assert!(read_request(input).is_none());
        for invalid in [
            "{}",
            "null\n",
            "[]\n",
            "bad\n",
            &format!("{}{{}}\n", " ".repeat(32768)),
        ] {
            assert!(read_request(invalid.as_bytes()).is_none());
        }
    }
}
