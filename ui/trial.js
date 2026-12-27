export function initTrial({ $ }) {
  $("#trial").hidden = false;
  $("#trial").onclick = async () => {
    $("#temporary").showModal();
    const status = $("#temporary section");
    try {
      const result = await fetch("/trial");
      status.textContent = await result.text();
    } catch {
      status.textContent = "Demo server unavailable.";
    }
  };
}
