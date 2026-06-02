(function () {
  function getBilling() {
    var active = document.querySelector("[data-billing].is-active");
    return active ? active.getAttribute("data-billing") : "monthly";
  }

  function setMessage(message, isError) {
    var targets = document.querySelectorAll("[data-checkout-message]");
    targets.forEach(function (target) {
      target.textContent = message || "";
      target.style.color = isError ? "#c02f2f" : "#606672";
    });
  }

  function setLoading(button, loading) {
    if (!button) return;
    if (loading) {
      button.setAttribute("aria-busy", "true");
      button.dataset.originalText = button.textContent;
      button.textContent = "Opening checkout";
    } else {
      button.removeAttribute("aria-busy");
      if (button.dataset.originalText) button.textContent = button.dataset.originalText;
    }
  }

  function collectCheckoutPayload(plan, billing, email, button) {
    var payload = { plan: plan, billing: billing, email: email || "" };
    var form = button && button.closest("form");

    if (form && window.FormData) {
      var formData = new FormData(form);
      payload.plan = formData.get("plan") || payload.plan;
      payload.email = formData.get("email") || payload.email;
      payload.owner_name = formData.get("name") || "";
      payload.business_name = formData.get("business") || "";
      payload.lead_problem = formData.get("problem") || "";
    }

    payload.source_path = window.location.pathname || "/";
    return payload;
  }

  async function startCheckout(plan, billing, email, button) {
    setLoading(button, true);
    setMessage("", false);

    try {
      var payload = collectCheckoutPayload(plan, billing, email, button);
      var res = await fetch("/.netlify/functions/create-checkout-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Checkout is not configured yet.");
      }
      window.location.href = data.url;
    } catch (err) {
      setMessage(err.message || "Checkout is not configured yet.", true);
      setLoading(button, false);
    }
  }

  document.addEventListener("click", function (event) {
    var billingButton = event.target.closest("[data-billing]");
    if (billingButton) {
      event.preventDefault();
      var billing = billingButton.getAttribute("data-billing");
      document.querySelectorAll("[data-billing]").forEach(function (button) {
        button.classList.toggle("is-active", button === billingButton);
      });
      document.querySelectorAll("[data-price-monthly]").forEach(function (card) {
        var price = card.getAttribute("data-price-" + billing) || card.getAttribute("data-price-monthly");
        var label = card.getAttribute("data-label-" + billing) || "/month";
        var setup = card.getAttribute("data-setup") || "";
        var priceNode = card.querySelector("[data-plan-price]");
        var labelNode = card.querySelector("[data-plan-label]");
        var setupNode = card.querySelector("[data-plan-setup]");
        if (priceNode) priceNode.textContent = price;
        if (labelNode) labelNode.textContent = label;
        if (setupNode && setup) setupNode.textContent = setup;
      });
      return;
    }

    var checkoutButton = event.target.closest("[data-checkout-plan]");
    if (checkoutButton) {
      event.preventDefault();
      var plan = checkoutButton.getAttribute("data-checkout-plan");
      var billingCycle = checkoutButton.getAttribute("data-checkout-billing") || getBilling();
      var emailInput = document.querySelector("[data-checkout-email]");
      startCheckout(plan, billingCycle, emailInput && emailInput.value, checkoutButton);
    }
  });
})();
