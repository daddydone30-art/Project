$webhookUrl = $env:WEBHOOK_URL
if ([string]::IsNullOrWhiteSpace($webhookUrl)) {
    throw "WEBHOOK_URL is not set."
}

$headers = @{
    "Accept" = "application/json"
}

$payload = @{
    content = "webhook diagnostic ping"
} | ConvertTo-Json -Depth 4

try {
    $response = Invoke-WebRequest `
        -UseBasicParsing `
        -Uri $webhookUrl `
        -Method POST `
        -Headers $headers `
        -ContentType "application/json" `
        -Body $payload

    Write-Output "Status: $($response.StatusCode)"
    Write-Output $response.Content
}
catch {
    Write-Error "Request failed: $($_.Exception.Message)"
    if ($_.Exception.Response) {
        $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
        Write-Output "Body: $($reader.ReadToEnd())"
    }
}
