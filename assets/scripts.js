$(function () {
  $('[data-toggle="tooltip"]').tooltip()
})

$(document).ready(function() {
    $("#contactForm").on('submit', function(e) {
        e.preventDefault();
        $("button#contactSubmit").html("Wait..").attr("disabled", "disabled");
        var b = $.ajax({
                url: "https://www.sdeskills.com/scripts/slack/request_invite.php",
                type: "post",
                data: $("#contactForm").serialize(),
                success: function(d) {
                    $("button#contactSubmit").html("Subscribed...").attr("disabled", "disabled")
                },
                error: function(d) {
                    $("button#contactSubmit").html("Failed...").attr("disabled", "disabled");
                    setTimeout(function() {
                        $("button#contactSubmit").html("Submit").prop("disabled", false)
                    }, 2000)
                }
            })
    });

    $("#slackInvite").on('submit', function(e) {
        e.preventDefault();
        $("button#slackSubmit").html("Wait..").attr("disabled", "disabled");
        var b = $.ajax({
                url: "https://www.sdeskills.com/scripts/slack/request_invite.php",
                type: "post",
                data: $("#slackInvite").serialize(),
                success: function(d) {
                    $("button#slackSubmit").html("Invited...").attr("disabled", "disabled");
                    if (window.sdeskillsDiscordConversion) window.sdeskillsDiscordConversion();
                },
                error: function(d) {
                    $("button#slackSubmit").html("Failed...").attr("disabled", "disabled");
                    setTimeout(function() {
                        $("button#slackSubmit").html("Submit").prop("disabled", false)
                    }, 2000)
                }
            })
    });

    $("#challenge").on('submit', function(e) {
        e.preventDefault();
        $("button#challengeSubmit").html("Wait..").attr("disabled", "disabled");
        var b = $.ajax({
                url: "https://www.sdeskills.com/scripts/subscribe.php",
                type: "post",
                data: $("#challenge").serialize(),
                success: function(d) {
                    $("button#challengeSubmit").html("Invited...").attr("disabled", "disabled")
                },
                error: function(d) {
                    $("button#challengeSubmit").html("Failed...").attr("disabled", "disabled");
                    setTimeout(function() {
                        $("button#challengeSubmit").html("Submit").prop("disabled", false)
                    }, 2000)
                }
            })
    });


 });

// Click-to-play YouTube thumbnails: load the player only when a visitor asks for it (keeps the page light).
document.addEventListener('click', function (e) {
  var a = e.target.closest && e.target.closest('a.yt-facade');
  if (!a) return;
  e.preventDefault();
  var f = document.createElement('iframe');
  f.src = 'https://www.youtube-nocookie.com/embed/' + a.getAttribute('data-yt') + '?autoplay=1&rel=0';
  f.title = a.getAttribute('title') || 'YouTube video';
  f.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture';
  f.allowFullscreen = true;
  var box = document.createElement('div');
  box.className = 'yt-facade';
  box.appendChild(f);
  a.parentNode.replaceChild(box, a);
});
